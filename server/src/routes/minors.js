import { Router } from 'express';
import { getDb } from '../db.js';
import { authenticate, parseUserRoles, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { computeAgeFromBirthDate } from '../lib/ageRules.js';

const router = Router();

router.use(authenticate);

function normalizeGender(raw) {
  if (raw === undefined || raw === null) return null;
  const val = String(raw).trim().toLowerCase();
  return ['homme', 'femme', 'autre'].includes(val) ? val : null;
}

function normalizeOptionalText(raw) {
  if (raw === undefined || raw === null) return null;
  const val = String(raw).trim();
  return val || null;
}

router.get('/', (req, res) => {
  const db = getDb();
  const canInspectOther = userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire', 'encadrant');
  const targetUserId =
    canInspectOther && req.query.user_id ? Number(req.query.user_id) : req.user.id;

  if (targetUserId !== req.user.id && !userHasAnyRole(req.user, 'administrateur')) {
    const parent = db.prepare('SELECT role, roles_json FROM users WHERE id = ?').get(targetUserId);
    if (parent && parseUserRoles(parent).includes('administrateur')) {
      throw new AppError(403, 'Accès refusé aux profils mineurs de l’administrateur.');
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
    const gender = normalizeGender(req.body?.gender);
    const parentRelationship = normalizeOptionalText(req.body?.parent_relationship);
    const emergencyContactName = normalizeOptionalText(req.body?.emergency_contact_name);
    const emergencyContactPhone = normalizeOptionalText(req.body?.emergency_contact_phone);
    const emergencyContactRelationship = normalizeOptionalText(
      req.body?.emergency_contact_relationship
    );

    if (!firstName || !lastName) {
      throw new AppError(400, 'Prénom et nom du mineur sont obligatoires.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      throw new AppError(400, 'Date de naissance invalide (format attendu AAAA-MM-JJ).');
    }
    const age = computeAgeFromBirthDate(birthDate);
    if (age === null || age < 0 || age >= 18) {
      throw new AppError(400, 'La date de naissance doit correspondre à un mineur (moins de 18 ans).');
    }

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO minors (
           parent_user_id, first_name, last_name, birth_date,
           gender, parent_relationship,
           emergency_contact_name, emergency_contact_phone, emergency_contact_relationship
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        firstName,
        lastName,
        birthDate,
        gender,
        parentRelationship,
        emergencyContactName,
        emergencyContactPhone,
        emergencyContactRelationship
      );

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
      userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (!canEdit) {
      throw new AppError(403, 'Accès refusé pour ce profil mineur.');
    }
    if (existing.parent_user_id !== req.user.id && !userHasAnyRole(req.user, 'administrateur')) {
      const parent = db.prepare('SELECT role, roles_json FROM users WHERE id = ?').get(existing.parent_user_id);
      if (parent && parseUserRoles(parent).includes('administrateur')) {
        throw new AppError(403, 'Impossible de modifier un profil mineur de l’administrateur.');
      }
    }

    const firstName =
      req.body?.first_name !== undefined ? String(req.body.first_name).trim() : existing.first_name;
    const lastName =
      req.body?.last_name !== undefined ? String(req.body.last_name).trim() : existing.last_name;
    const birthDate =
      req.body?.birth_date !== undefined ? String(req.body.birth_date).trim() : existing.birth_date;
    const gender =
      req.body?.gender !== undefined ? normalizeGender(req.body.gender) : existing.gender;
    const parentRelationship =
      req.body?.parent_relationship !== undefined
        ? normalizeOptionalText(req.body.parent_relationship)
        : existing.parent_relationship;
    const emergencyContactName =
      req.body?.emergency_contact_name !== undefined
        ? normalizeOptionalText(req.body.emergency_contact_name)
        : existing.emergency_contact_name;
    const emergencyContactPhone =
      req.body?.emergency_contact_phone !== undefined
        ? normalizeOptionalText(req.body.emergency_contact_phone)
        : existing.emergency_contact_phone;
    const emergencyContactRelationship =
      req.body?.emergency_contact_relationship !== undefined
        ? normalizeOptionalText(req.body.emergency_contact_relationship)
        : existing.emergency_contact_relationship;

    if (!firstName || !lastName || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      throw new AppError(400, 'Informations mineur invalides.');
    }
    if (req.body?.birth_date !== undefined) {
      const age = computeAgeFromBirthDate(birthDate);
      if (age === null || age < 0 || age >= 18) {
        throw new AppError(400, 'La date de naissance doit correspondre à un mineur (moins de 18 ans).');
      }
    }

    db.prepare(
      `UPDATE minors
       SET first_name = ?, last_name = ?, birth_date = ?,
           gender = ?, parent_relationship = ?,
           emergency_contact_name = ?, emergency_contact_phone = ?, emergency_contact_relationship = ?
       WHERE id = ?`
    ).run(
      firstName,
      lastName,
      birthDate,
      gender,
      parentRelationship,
      emergencyContactName,
      emergencyContactPhone,
      emergencyContactRelationship,
      minorId
    );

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
      userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (!canDelete) {
      throw new AppError(403, 'Accès refusé pour ce profil mineur.');
    }
    if (existing.parent_user_id !== req.user.id && !userHasAnyRole(req.user, 'administrateur')) {
      const parent = db.prepare('SELECT role, roles_json FROM users WHERE id = ?').get(existing.parent_user_id);
      if (parent && parseUserRoles(parent).includes('administrateur')) {
        throw new AppError(403, 'Impossible de supprimer un profil mineur de l’administrateur.');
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
