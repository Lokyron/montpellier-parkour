import { Router } from 'express';
import { getDb } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';

const router = Router();

router.use(authenticate);

router.get('/', (req, res) => {
  const db = getDb();
  const canInspectOther = ['super_admin', 'secretaire'].includes(req.user.role);
  const targetUserId =
    canInspectOther && req.query.user_id ? Number(req.query.user_id) : req.user.id;

  if (targetUserId !== req.user.id && req.user.role !== 'super_admin') {
    const parent = db.prepare('SELECT role FROM users WHERE id = ?').get(targetUserId);
    if (parent?.role === 'super_admin') {
      throw new AppError(403, 'Accès refusé aux profils mineurs du super-administrateur.');
    }
  }

  const minors = db
    .prepare('SELECT * FROM minors WHERE parent_user_id = ? ORDER BY created_at DESC, id DESC')
    .all(targetUserId);

  res.json({ minors });
});

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const firstName = String(req.body?.first_name || '').trim();
    const lastName = String(req.body?.last_name || '').trim();
    const birthDate = String(req.body?.birth_date || '').trim();

    if (!firstName || !lastName) {
      throw new AppError(400, 'Prénom et nom du mineur sont obligatoires.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      throw new AppError(400, 'Date de naissance invalide (format attendu AAAA-MM-JJ).');
    }

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO minors (parent_user_id, first_name, last_name, birth_date)
         VALUES (?, ?, ?, ?)`
      )
      .run(req.user.id, firstName, lastName, birthDate);

    const minor = db.prepare('SELECT * FROM minors WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ minor });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const minorId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);

    if (!existing) {
      throw new AppError(404, 'Profil mineur introuvable.');
    }

    const canEdit =
      existing.parent_user_id === req.user.id ||
      ['super_admin', 'secretaire'].includes(req.user.role);
    if (!canEdit) {
      throw new AppError(403, 'Accès refusé pour ce profil mineur.');
    }
    if (existing.parent_user_id !== req.user.id && req.user.role !== 'super_admin') {
      const parent = db.prepare('SELECT role FROM users WHERE id = ?').get(existing.parent_user_id);
      if (parent?.role === 'super_admin') {
        throw new AppError(403, 'Impossible de modifier un profil mineur du super-administrateur.');
      }
    }

    const firstName =
      req.body?.first_name !== undefined ? String(req.body.first_name).trim() : existing.first_name;
    const lastName =
      req.body?.last_name !== undefined ? String(req.body.last_name).trim() : existing.last_name;
    const birthDate =
      req.body?.birth_date !== undefined ? String(req.body.birth_date).trim() : existing.birth_date;

    if (!firstName || !lastName || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      throw new AppError(400, 'Informations mineur invalides.');
    }

    db.prepare(
      'UPDATE minors SET first_name = ?, last_name = ?, birth_date = ? WHERE id = ?'
    ).run(firstName, lastName, birthDate, minorId);

    const minor = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);
    res.json({ minor });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const minorId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);

    if (!existing) {
      throw new AppError(404, 'Profil mineur introuvable.');
    }

    const canDelete =
      existing.parent_user_id === req.user.id ||
      ['super_admin', 'secretaire'].includes(req.user.role);
    if (!canDelete) {
      throw new AppError(403, 'Accès refusé pour ce profil mineur.');
    }
    if (existing.parent_user_id !== req.user.id && req.user.role !== 'super_admin') {
      const parent = db.prepare('SELECT role FROM users WHERE id = ?').get(existing.parent_user_id);
      if (parent?.role === 'super_admin') {
        throw new AppError(403, 'Impossible de supprimer un profil mineur du super-administrateur.');
      }
    }

    const activeMembership = db
      .prepare("SELECT id FROM memberships WHERE minor_id = ? AND status = 'active'")
      .get(minorId);
    if (activeMembership) {
      throw new AppError(409, 'Impossible de supprimer un mineur ayant une adhésion active.');
    }

    db.prepare('DELETE FROM minors WHERE id = ?').run(minorId);
    res.json({ ok: true });
  })
);

export default router;
