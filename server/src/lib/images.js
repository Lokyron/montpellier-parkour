import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { AppError } from '../middleware/error.js';

export const DISPLAY_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.tiff',
  '.tif',
  '.heic',
  '.heif',
  '.bmp',
]);

export const DISPLAY_IMAGE_MIME_RE =
  /^image\/(jpeg|jpg|png|webp|avif|gif|tiff|heic|heif|bmp|x-ms-bmp)$/i;

export function isAcceptedDisplayImage(file) {
  const ext = path.extname(file?.originalname || '').toLowerCase();
  const mime = String(file?.mimetype || '').toLowerCase();
  return DISPLAY_IMAGE_EXTENSIONS.has(ext) && DISPLAY_IMAGE_MIME_RE.test(mime);
}

/**
 * Converts an uploaded image file to optimized WebP and updates multer file metadata in place.
 */
export async function convertUploadedImageToWebp(
  file,
  { maxDimension = 1920, quality = 82 } = {}
) {
  if (!file?.path || !fs.existsSync(file.path)) return file;

  const dir = path.dirname(file.path);
  const baseName = path.basename(file.path, path.extname(file.path));
  const targetPath = path.join(dir, `${baseName}.webp`);
  const tmpPath = path.join(dir, `${baseName}.tmp-${Date.now()}.webp`);

  try {
    await sharp(file.path)
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 4 })
      .toFile(tmpPath);

    if (file.path !== targetPath && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
    fs.renameSync(tmpPath, targetPath);

    const stat = fs.statSync(targetPath);
    file.path = targetPath;
    file.filename = path.basename(targetPath);
    file.mimetype = 'image/webp';
    file.size = stat.size;
    return file;
  } catch {
    for (const p of [tmpPath, file.path]) {
      if (p && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
    throw new AppError(400, 'Fichier image invalide ou non pris en charge.');
  }
}

/**
 * Compresses an uploaded adhesion document image in its original format (PDFs are left untouched).
 */
export async function compressDocumentImageInPlace(
  file,
  { maxDimension = 2400, quality = 82 } = {}
) {
  if (!file?.path || !fs.existsSync(file.path)) return file;

  const ext = path.extname(file.path).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return file;
  }

  const tmpPath = `${file.path}.tmp`;
  try {
    let pipeline = sharp(file.path)
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: 'inside',
        withoutEnlargement: true,
      });

    if (ext === '.png') {
      pipeline = pipeline.png({ compressionLevel: 9, palette: true });
    } else if (ext === '.webp') {
      pipeline = pipeline.webp({ quality, effort: 4 });
    } else {
      pipeline = pipeline.jpeg({ quality, mozjpeg: true });
    }

    await pipeline.toFile(tmpPath);

    const origSize = fs.statSync(file.path).size;
    const newSize = fs.statSync(tmpPath).size;
    if (newSize < origSize) {
      fs.renameSync(tmpPath, file.path);
      file.size = newSize;
    } else {
      fs.unlinkSync(tmpPath);
    }
    return file;
  } catch {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup errors
      }
    }
    return file;
  }
}
