import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { authenticate, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { compressDocumentImageInPlace } from '../lib/images.js';
import sharp from 'sharp';

const router = Router();

export const ALLOWED_DOC_TYPES = [
  'reglement',
  'droit_image',
  'rc',
  'medical',
  'photo',
  'pass_sport',
];

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = getConfig().uploadsDir;
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          400,
          'Format de fichier non autorisé. Formats acceptés : PDF, JPG, PNG, WEBP.'
        )
      );
    }
    return cb(null, true);
  },
});

function cleanupUploadedFile(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

router.use(authenticate);

router.post(
  '/upload',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'Aucun fichier transmis.');
    }

    const membershipId = Number(req.body?.membership_id);
    const docType = String(req.body?.doc_type || '').trim();

    if (!membershipId || !ALLOWED_DOC_TYPES.includes(docType)) {
      cleanupUploadedFile(file.path);
      throw new AppError(
        400,
        `Paramètres invalides. Types autorisés : ${ALLOWED_DOC_TYPES.join(', ')}.`
      );
    }

    const db = getDb();
    const membership = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membershipId);
    if (!membership) {
      cleanupUploadedFile(file.path);
      throw new AppError(404, 'Dossier d’adhésion introuvable.');
    }

    const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (
      membership.user_id !== req.user.id &&
      !isStaff
    ) {
      cleanupUploadedFile(file.path);
      throw new AppError(403, 'Accès refusé à ce dossier.');
    }

    const existing = db
      .prepare('SELECT * FROM documents WHERE membership_id = ? AND doc_type = ?')
      .get(membershipId, docType);

    if (existing && !isStaff && existing.status !== 'rejected') {
      cleanupUploadedFile(file.path);
      throw new AppError(
        403,
        'Ce document ne peut plus être modifié. Seule une pièce refusée par l’administration peut être remplacée.'
      );
    }

    await compressDocumentImageInPlace(file, { maxDimension: 2400, quality: 82 });
    const relativeFilename = path.basename(file.path);

    let documentId;
    if (existing) {
      const oldFullPath = path.join(getConfig().uploadsDir, path.basename(existing.file_path));
      db.prepare(
        `UPDATE documents
         SET file_path = ?, original_name = ?, status = 'pending',
             review_note = NULL, reviewed_by = NULL, reviewed_at = NULL,
             created_at = datetime('now')
         WHERE id = ?`
      ).run(relativeFilename, file.originalname, existing.id);
      cleanupUploadedFile(oldFullPath);
      documentId = existing.id;
    } else {
      const info = db
        .prepare(
          `INSERT INTO documents (membership_id, user_id, doc_type, file_path, original_name, status)
           VALUES (?, ?, ?, ?, ?, 'pending')`
        )
        .run(membershipId, membership.user_id, docType, relativeFilename, file.originalname);
      documentId = info.lastInsertRowid;
    }

    if (membership.status === 'rejected') {
      db.prepare("UPDATE memberships SET status = 'pending_docs' WHERE id = ?").run(membershipId);
    }

    // Use the registration photo as the member's default profile avatar if none is set yet
    if (docType === 'photo' && !membership.minor_id) {
      const owner = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(membership.user_id);
      if (owner && !owner.avatar_url) {
        try {
          const avatarsDir = path.join(getConfig().uploadsDir, 'avatars');
          fs.mkdirSync(avatarsDir, { recursive: true });
          const avatarFilename = `${crypto.randomUUID()}.webp`;
          const avatarPath = path.join(avatarsDir, avatarFilename);
          await sharp(file.path)
            .rotate()
            .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82, effort: 4 })
            .toFile(avatarPath);
          db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(
            `/api/public/avatars/${avatarFilename}`,
            membership.user_id
          );
        } catch {
          // Ignore if uploaded photo cannot be converted to avatar
        }
      }
    }

    const doc = db
      .prepare(
        `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
         FROM documents WHERE id = ?`
      )
      .get(documentId);

    res.status(201).json({
      document: {
        ...doc,
        file_url: `/api/documents/${doc.id}/file`,
      },
    });
  })
);

router.get(
  '/:id/file',
  asyncHandler(async (req, res) => {
    const docId = Number(req.params.id);
    const db = getDb();
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);

    if (!doc) {
      throw new AppError(404, 'Pièce justificative introuvable.');
    }

    const isOwner = doc.user_id === req.user.id;
    const isStaff = userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire');
    if (!isOwner && !isStaff) {
      throw new AppError(403, 'Accès refusé à cette pièce justificative.');
    }

    const uploadsRoot = path.resolve(getConfig().uploadsDir);
    const resolvedPath = path.resolve(uploadsRoot, path.basename(doc.file_path));
    if (!resolvedPath.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
      throw new AppError(404, 'Fichier introuvable sur le disque.');
    }

    const isPdf = path.extname(resolvedPath).toLowerCase() === '.pdf';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      isPdf ? "default-src 'self'; object-src 'self'" : "default-src 'none'; sandbox"
    );
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(doc.original_name)}"`
    );
    res.sendFile(resolvedPath);
  })
);

export default router;
