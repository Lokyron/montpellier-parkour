import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { moveToTrash } from '../lib/trash.js';

const router = Router();
const STAFF_ROLES = ['administrateur', 'president', 'tresorier', 'secretaire', 'encadrant'];

function getSpotsMediaDir() {
  const { uploadsDir } = getConfig();
  const dir = path.join(uploadsDir, 'spots');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const spotUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, getSpotsMediaDir()),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      cb(null, `spot-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (/^image\/(jpeg|jpg|png|webp)$/i.test(file.mimetype || '') && ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'Format image non supporté (JPG, PNG, WEBP uniquement).'));
    }
  },
});

function formatSpot(row) {
  return {
    id: `db-${row.id}`,
    db_id: row.id,
    category: row.category,
    name: row.name,
    desc: row.description || '',
    activities: row.activities || '',
    image_url: row.image_url || null,
    coords: [Number(row.lat), Number(row.lng)],
    status: row.status,
    submitted_by_user_id: row.submitted_by_user_id,
    submitted_by_name: row.submitted_by_name || null,
    review_note: row.review_note || null,
    created_at: row.created_at,
    reviewed_at: row.reviewed_at,
  };
}

// Public: serve uploaded spot photo
router.get('/media/:filename', (req, res, next) => {
  try {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      throw new AppError(400, 'Nom de fichier invalide.');
    }
    const spotsRoot = path.resolve(getSpotsMediaDir());
    const safeName = path.basename(rawName);
    const filePath = path.resolve(spotsRoot, safeName);
    if (!filePath.startsWith(spotsRoot + path.sep) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      throw new AppError(404, 'Photo introuvable.');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
});

// Authenticated: upload a spot photo
router.post(
  '/upload',
  authenticate,
  spotUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'Aucune image reçue.');
    }
    res.status(201).json({
      url: `/api/spots/media/${encodeURIComponent(req.file.filename)}`,
    });
  })
);

// Public: approved spots & voyages for the interactive map
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM map_spots
         WHERE status = 'approved'
         ORDER BY category ASC, id ASC`
      )
      .all();
    res.json({
      spots: rows.filter((r) => r.category === 'spots').map(formatSpot),
      voyages: rows.filter((r) => r.category === 'voyages').map(formatSpot),
    });
  })
);

// Authenticated: member's own proposed spots
router.get(
  '/mine',
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM map_spots
         WHERE submitted_by_user_id = ?
         ORDER BY id DESC`
      )
      .all(req.user.id);
    res.json({ spots: rows.map(formatSpot) });
  })
);

// Authenticated: quick-add spot (auto-approved for staff/encadrant, pending review for members)
router.post(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const category = req.body?.category === 'voyages' ? 'voyages' : 'spots';
    const description = req.body?.description ? String(req.body.description).trim() : null;
    const activities = req.body?.activities ? String(req.body.activities).trim() : null;
    const imageUrl = req.body?.image_url ? String(req.body.image_url).trim() : null;
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);

    if (!name || name.length < 2) {
      throw new AppError(400, 'Le nom du spot est requis (2 caractères min.).');
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new AppError(400, 'Coordonnées GPS invalides.');
    }

    const isStaff = STAFF_ROLES.includes(req.user.role);
    const status = isStaff ? 'approved' : 'pending';
    const db = getDb();

    const info = db
      .prepare(
        `INSERT INTO map_spots (
           category, name, description, activities, image_url, lat, lng,
           status, submitted_by_user_id, reviewed_by_user_id, reviewed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        category,
        name,
        description,
        activities,
        imageUrl,
        lat,
        lng,
        status,
        req.user.id,
        isStaff ? req.user.id : null,
        isStaff ? new Date().toISOString() : null
      );

    const created = db.prepare('SELECT * FROM map_spots WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({
      spot: formatSpot(created),
      publishedImmediately: isStaff,
    });
  })
);

// Staff / Encadrant: list all spots (pending first) for review & management
router.get(
  '/admin',
  authenticate,
  requireRole(...STAFF_ROLES),
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT ms.*,
                TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS submitted_by_name
         FROM map_spots ms
         LEFT JOIN users u ON u.id = ms.submitted_by_user_id
         ORDER BY CASE ms.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, ms.id DESC`
      )
      .all();
    res.json({ spots: rows.map(formatSpot) });
  })
);

// Staff / Encadrant: approve or reject a member-proposed spot
router.put(
  '/:id/review',
  authenticate,
  requireRole(...STAFF_ROLES),
  asyncHandler(async (req, res) => {
    const spotId = Number(req.params.id);
    const status = String(req.body?.status || '').trim();
    const reviewNote = req.body?.review_note ? String(req.body.review_note).trim() : null;

    if (!['approved', 'rejected'].includes(status)) {
      throw new AppError(400, 'Statut invalide (approved ou rejected).');
    }

    const db = getDb();
    const existing = db.prepare('SELECT * FROM map_spots WHERE id = ?').get(spotId);
    if (!existing) {
      throw new AppError(404, 'Spot introuvable.');
    }

    db.prepare(
      `UPDATE map_spots
       SET status = ?, review_note = ?, reviewed_by_user_id = ?, reviewed_at = datetime('now')
       WHERE id = ?`
    ).run(status, reviewNote, req.user.id, spotId);

    const updated = db.prepare('SELECT * FROM map_spots WHERE id = ?').get(spotId);
    res.json({ spot: formatSpot(updated) });
  })
);

// Staff / Encadrant: delete a spot
router.delete(
  '/:id',
  authenticate,
  requireRole(...STAFF_ROLES),
  asyncHandler(async (req, res) => {
    const spotId = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM map_spots WHERE id = ?').get(spotId);
    if (!existing) {
      throw new AppError(404, 'Spot introuvable.');
    }
    moveToTrash(db, {
      entityType: 'spot',
      entityId: spotId,
      title: `Spot : ${existing.name}`,
      actionType: 'delete',
      snapshot: { spot: existing },
      user: req.user,
    });
    db.prepare('DELETE FROM map_spots WHERE id = ?').run(spotId);
    res.json({ deleted: true });
  })
);

export default router;
