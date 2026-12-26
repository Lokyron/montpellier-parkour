import { AppError } from '../middleware/error.js';

export function buildUserSnapshot(db, userRow) {
  const minors = db.prepare('SELECT * FROM minors WHERE parent_user_id = ?').all(userRow.id);
  const memberships = db.prepare('SELECT * FROM memberships WHERE user_id = ?').all(userRow.id);
  return { user: userRow, minors, memberships };
}

export function moveToTrash(
  db,
  { entityType, entityId = null, title, actionType = 'delete', snapshot, user = null }
) {
  const deletedByName = user
    ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email
    : 'Système';

  const info = db
    .prepare(
      `INSERT INTO trash_items (entity_type, entity_id, title, action_type, snapshot_json, deleted_by, deleted_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      entityType,
      entityId ?? null,
      String(title || entityType),
      actionType,
      JSON.stringify(snapshot),
      user?.id ?? null,
      deletedByName
    );
  return info.lastInsertRowid;
}

function insertRow(db, table, row) {
  const keys = Object.keys(row);
  const cols = keys.join(', ');
  const placeholders = keys.map(() => '?').join(', ');
  const values = keys.map((k) => row[k]);
  db.prepare(`INSERT INTO ${table} (${cols}) VALUES (${placeholders})`).run(...values);
}

export function restoreFromTrash(db, trashId, adminUser) {
  const item = db.prepare('SELECT * FROM trash_items WHERE id = ?').get(Number(trashId));
  if (!item) {
    throw new AppError(404, 'Élément introuvable dans la corbeille.');
  }
  if (item.restored_at) {
    throw new AppError(409, 'Cet élément a déjà été restauré.');
  }

  let snapshot;
  try {
    snapshot = JSON.parse(item.snapshot_json);
  } catch {
    throw new AppError(500, 'Snapshot de corbeille corrompu.');
  }

  const tx = db.transaction(() => {
    const type = item.entity_type;

    if (type === 'user') {
      const u = snapshot.user;
      if (!u) throw new AppError(400, 'Données utilisateur manquantes.');
      const conflictEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(u.email);
      if (conflictEmail) {
        throw new AppError(409, `Un compte avec l’e-mail ${u.email} existe déjà.`);
      }
      const idTaken = db.prepare('SELECT id FROM users WHERE id = ?').get(u.id);
      const userToInsert = { ...u };
      if (idTaken) delete userToInsert.id;
      insertRow(db, 'users', userToInsert);
      const restoredUserId = idTaken
        ? db.prepare('SELECT id FROM users WHERE email = ?').get(u.email).id
        : u.id;

      const minorIdMap = new Map();
      for (const m of snapshot.minors || []) {
        const oldMinorId = m.id;
        const minorRow = { ...m, parent_user_id: restoredUserId };
        if (db.prepare('SELECT id FROM minors WHERE id = ?').get(minorRow.id)) {
          delete minorRow.id;
        }
        const info = insertRow(db, 'minors', minorRow);
        if (oldMinorId !== undefined && oldMinorId !== null) {
          minorIdMap.set(oldMinorId, Number(info.lastInsertRowid));
        }
      }

      for (const ms of snapshot.memberships || []) {
        const groupExists = db.prepare('SELECT id FROM course_groups WHERE id = ?').get(ms.group_id);
        if (!groupExists) continue;
        const mappedMinorId =
          ms.minor_id !== undefined && ms.minor_id !== null
            ? (minorIdMap.get(ms.minor_id) ?? null)
            : null;
        const msRow = { ...ms, user_id: restoredUserId, minor_id: mappedMinorId };
        if (db.prepare('SELECT id FROM memberships WHERE id = ?').get(msRow.id)) {
          delete msRow.id;
        }
        insertRow(db, 'memberships', msRow);
      }
    } else if (type === 'product') {
      if (snapshot.archived) {
        db.prepare('UPDATE products SET active = 1 WHERE id = ?').run(snapshot.product.id);
      } else {
        const p = { ...snapshot.product };
        if (db.prepare('SELECT id FROM products WHERE id = ?').get(p.id)) {
          delete p.id;
        }
        insertRow(db, 'products', p);
        const newProdId = p.id || db.prepare('SELECT last_insert_rowid() AS id').get().id;
        for (const v of snapshot.variants || []) {
          const vRow = { ...v, product_id: newProdId };
          if (db.prepare('SELECT id FROM product_variants WHERE id = ?').get(vRow.id)) {
            delete vRow.id;
          }
          insertRow(db, 'product_variants', vRow);
        }
      }
    } else if (type === 'event') {
      let restoredSessionId = null;
      if (snapshot.session) {
        const sess = { ...snapshot.session };
        if (db.prepare('SELECT id FROM planning_sessions WHERE id = ?').get(sess.id)) {
          delete sess.id;
        }
        insertRow(db, 'planning_sessions', sess);
        restoredSessionId = sess.id || db.prepare('SELECT last_insert_rowid() AS id').get().id;
      }
      const ev = { ...snapshot.event };
      if (restoredSessionId) ev.linked_session_id = restoredSessionId;
      if (ev.slug && db.prepare('SELECT id FROM events WHERE slug = ?').get(ev.slug)) {
        ev.slug = `${ev.slug}-restored-${Date.now()}`;
      }
      if (db.prepare('SELECT id FROM events WHERE id = ?').get(ev.id)) {
        delete ev.id;
      }
      insertRow(db, 'events', ev);
    } else if (type === 'promo') {
      const pr = { ...snapshot.promo };
      if (db.prepare('SELECT id FROM promo_codes WHERE UPPER(code) = UPPER(?)').get(pr.code)) {
        throw new AppError(409, `Le code promo ${pr.code} existe déjà.`);
      }
      if (db.prepare('SELECT id FROM promo_codes WHERE id = ?').get(pr.id)) {
        delete pr.id;
      }
      insertRow(db, 'promo_codes', pr);
    } else if (type === 'campaign') {
      const c = { ...snapshot.campaign, is_active: 0 };
      if (db.prepare('SELECT id FROM membership_campaigns WHERE season = ?').get(c.season)) {
        throw new AppError(409, `Une campagne pour la saison ${c.season} existe déjà.`);
      }
      if (db.prepare('SELECT id FROM membership_campaigns WHERE id = ?').get(c.id)) {
        delete c.id;
      }
      insertRow(db, 'membership_campaigns', c);
    } else if (type === 'course_group') {
      const g = { ...snapshot.group };
      if (db.prepare('SELECT id FROM course_groups WHERE slug = ?').get(g.slug)) {
        g.slug = `${g.slug}-restored-${Date.now()}`;
      }
      if (db.prepare('SELECT id FROM course_groups WHERE id = ?').get(g.id)) {
        delete g.id;
      }
      insertRow(db, 'course_groups', g);
    } else if (type === 'spot') {
      const sp = { ...snapshot.spot };
      if (db.prepare('SELECT id FROM map_spots WHERE id = ?').get(sp.id)) {
        delete sp.id;
      }
      insertRow(db, 'map_spots', sp);
    } else if (type === 'order_cancel') {
      const ord = db.prepare('SELECT id, status FROM orders WHERE id = ?').get(item.entity_id);
      if (!ord) throw new AppError(404, 'Commande introuvable.');
      if (ord.status === 'cancelled') {
        const items = db
          .prepare('SELECT variant_id, quantity FROM order_items WHERE order_id = ?')
          .all(ord.id);
        const decStmt = db.prepare(
          'UPDATE product_variants SET stock = MAX(0, stock - ?) WHERE id = ?'
        );
        for (const it of items) {
          decStmt.run(it.quantity, it.variant_id);
        }
        db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(
          snapshot.previous_status || 'paid',
          ord.id
        );
      }
    } else if (type === 'dossier_reject') {
      const ms = db.prepare('SELECT id, status FROM memberships WHERE id = ?').get(item.entity_id);
      if (!ms) throw new AppError(404, 'Dossier introuvable.');
      db.prepare('UPDATE memberships SET status = ?, review_note = ? WHERE id = ?').run(
        snapshot.previous_status || 'pending_docs',
        snapshot.previous_review_note || null,
        ms.id
      );
    } else {
      throw new AppError(400, `Type de restauration non supporté : ${type}`);
    }

    db.prepare(
      "UPDATE trash_items SET restored_at = datetime('now'), restored_by = ? WHERE id = ?"
    ).run(adminUser?.id ?? null, item.id);
  });

  tx();
  return db.prepare('SELECT * FROM trash_items WHERE id = ?').get(item.id);
}
