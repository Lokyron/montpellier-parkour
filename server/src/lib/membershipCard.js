import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { getConfig } from '../config.js';
import { escapeHtml, renderAmpEmailHtml, renderEmailNoticeBox, sendTransactionalEmail } from './brevo.js';

function resolveOfficialAsset(relPath) {
  const candidates = [
    path.resolve(import.meta.dirname, '../../../web-v4/public/assets/official', relPath),
    path.resolve(import.meta.dirname, '../../../web/dist/assets/official', relPath),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function loadImageAsPngBuffer(filePath, { width, height, fit = 'contain' }) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return await sharp(filePath)
      .rotate()
      .resize({ width, height, fit, withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

async function loadPhotoAsJpegBuffer(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return await sharp(filePath)
      .rotate()
      .resize({ width: 320, height: 380, fit: 'cover', position: 'centre' })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
}

export function isMembershipCardEligible(membership) {
  if (!membership || membership.status !== 'active') return false;
  const finalCents = Number(membership.final_price_cents || 0);
  if (finalCents === 0) return true;
  if (membership.capture_status === 'captured') return true;
  if (membership.paid_at && membership.capture_status !== 'authorized') return true;
  return false;
}

/**
 * Checks whether all required documents for a membership are approved.
 */
export function areRequiredDocumentsApproved(db, membership) {
  if (!membership) return false;
  const requiredTypes = ['reglement', 'rc', 'photo'];
  let healthRequiresMedical = false;
  if (membership.health_questionnaire_json) {
    try {
      const parsed = JSON.parse(membership.health_questionnaire_json);
      const values = Array.isArray(parsed) ? parsed : Object.values(parsed || {});
      healthRequiresMedical = values.some(
        (v) => v === true || String(v || '').trim().toLowerCase() === 'oui'
      );
    } catch {
      healthRequiresMedical = false;
    }
  }
  if (
    membership.is_adult_practitioner ||
    membership.medical_cert_required ||
    healthRequiresMedical
  ) {
    requiredTypes.push('medical');
  }

  const approvedRows = db
    .prepare("SELECT doc_type FROM documents WHERE membership_id = ? AND status = 'approved'")
    .all(membership.id);
  const approvedTypes = new Set(approvedRows.map((d) => d.doc_type));
  return requiredTypes.every((t) => approvedTypes.has(t));
}

export function formatMemberCardNumber(membership) {
  const seasonYear = String(membership?.season || '2026').slice(0, 4) || '2026';
  return `AMP-${seasonYear}-${String(membership?.id || 0).padStart(4, '0')}`;
}

function formatFrenchDate(isoDate) {
  if (!isoDate) return '—';
  const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getMembershipCardData(db, membershipId) {
  const row = db
    .prepare(
      `SELECT m.*,
              u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name,
              u.birth_date AS user_birth_date, u.avatar_url AS user_avatar_url,
              mi.first_name AS minor_first_name, mi.last_name AS minor_last_name,
              mi.birth_date AS minor_birth_date,
              cg.name AS group_name
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       JOIN course_groups cg ON cg.id = m.group_id
       LEFT JOIN minors mi ON mi.id = m.minor_id
       WHERE m.id = ?`
    )
    .get(membershipId);

  if (!row) return null;

  const photoDoc = db
    .prepare(
      `SELECT file_path FROM documents
       WHERE membership_id = ? AND doc_type = 'photo'
       ORDER BY id DESC LIMIT 1`
    )
    .get(membershipId);

  const { uploadsDir } = getConfig();
  let photoPath = null;
  if (photoDoc?.file_path) {
    const candidate = path.resolve(uploadsDir, path.basename(photoDoc.file_path));
    if (fs.existsSync(candidate)) photoPath = candidate;
  } else if (!row.minor_id && row.user_avatar_url?.startsWith('/api/public/avatars/')) {
    const candidate = path.resolve(uploadsDir, 'avatars', path.basename(row.user_avatar_url));
    if (fs.existsSync(candidate)) photoPath = candidate;
  }

  const firstName = row.minor_id ? row.minor_first_name : row.user_first_name;
  const lastName = row.minor_id ? row.minor_last_name : row.user_last_name;
  const birthDate = row.minor_id ? row.minor_birth_date : row.user_birth_date;

  return {
    membership: row,
    fullName: `${firstName || ''} ${String(lastName || '').toUpperCase()}`.trim(),
    firstName: firstName || '',
    groupName: row.group_name || 'Parkour',
    season: row.season || '2026-2027',
    cardNumber: formatMemberCardNumber(row),
    birthDateFormatted: formatFrenchDate(birthDate),
    photoPath,
  };
}

/**
 * Generates the nominative AMP membership card PDF buffer matching the approved design.
 */
export async function generateMembershipCardPdf(db, membershipId) {
  const data = getMembershipCardData(db, membershipId);
  if (!data) return null;

  const ampLogoBuf = await loadImageAsPngBuffer(
    resolveOfficialAsset('drive/visuel-face-blanc-trim.webp'),
    { width: 96, height: 96 }
  );
  const fpkLogoBuf = await loadImageAsPngBuffer(resolveOfficialAsset('logo-fpk.webp'), {
    width: 140,
    height: 70,
  });
  const memberPhotoBuf = await loadPhotoAsJpegBuffer(data.photoPath);

  const W = 540;
  const H = 315;

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [W, H],
      margin: 0,
      info: {
        Title: `Carte Adhérent ${data.cardNumber} — ${data.fullName}`,
        Author: 'Association Montpellier Parkour (AMP)',
      },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Card background (#FAF8F5)
    doc.rect(0, 0, W, H).fill('#FAF8F5');

    // Header (#141821) + Azure stripe (#0284C7)
    doc.rect(0, 0, W, 68).fill('#141821');
    doc.rect(0, 68, W, 4).fill('#0284C7');

    if (ampLogoBuf) {
      doc.image(ampLogoBuf, 22, 14, { fit: [40, 40], align: 'center', valign: 'center' });
    }

    doc
      .fillColor('#38BDF8')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('CARTE D’ADHÉRENT OFFICIELLE', 74, 17, { characterSpacing: 0.8 });

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text('Association Montpellier Parkour', 74, 32);

    doc
      .fillColor('#CBD5E1')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('SAISON', W - 110, 17, { width: 88, align: 'right' });

    doc
      .fillColor('#FFFFFF')
      .font('Courier-Bold')
      .fontSize(12.5)
      .text(data.season, W - 110, 32, { width: 88, align: 'right' });

    // Member Photo (96 x 114)
    const photoX = 24;
    const photoY = 94;
    const photoW = 96;
    const photoH = 114;

    doc.roundedRect(photoX - 2, photoY - 2, photoW + 4, photoH + 4, 10).fill('#0284C7');
    if (memberPhotoBuf) {
      doc.save();
      doc.roundedRect(photoX, photoY, photoW, photoH, 8).clip();
      doc.image(memberPhotoBuf, photoX, photoY, { width: photoW, height: photoH });
      doc.restore();
    } else {
      doc.roundedRect(photoX, photoY, photoW, photoH, 8).fill('#E5E0D8');
      doc
        .fillColor('#525B6C')
        .font('Helvetica-Bold')
        .fontSize(18)
        .text(
          data.fullName
            .split(' ')
            .map((p) => p[0] || '')
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'AMP',
          photoX,
          photoY + 46,
          { width: photoW, align: 'center' }
        );
    }

    // Identity Details
    const infoX = 138;
    doc
      .fillColor('#525B6C')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('PRATIQUANT(E)', infoX, 96);

    doc
      .fillColor('#141821')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(data.fullName, infoX, 110, { width: 245, ellipsis: true });

    // Group badge
    const groupText = data.groupName;
    const groupBadgeW = Math.min(230, Math.max(115, groupText.length * 6.5 + 20));
    doc.roundedRect(infoX, 140, groupBadgeW, 20, 10).fill('#E0F2FE');
    doc
      .fillColor('#0369A1')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(groupText, infoX, 145, { width: groupBadgeW, align: 'center' });

    // Validated badge
    doc.roundedRect(infoX, 166, 122, 18, 9).fill('#D1FAE5');
    doc
      .fillColor('#059669')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('Adhésion validée', infoX, 170.5, { width: 122, align: 'center' });

    // Member ID & DOB
    doc
      .fillColor('#525B6C')
      .font('Helvetica')
      .fontSize(9.5)
      .text('N° Adhérent :', infoX, 196);
    doc
      .fillColor('#141821')
      .font('Courier-Bold')
      .fontSize(10)
      .text(data.cardNumber, infoX + 68, 196);

    doc
      .fillColor('#525B6C')
      .font('Helvetica')
      .fontSize(9.5)
      .text('Né(e) le :', infoX + 168, 196);
    doc
      .fillColor('#141821')
      .font('Courier-Bold')
      .fontSize(10)
      .text(data.birthDateFormatted, infoX + 214, 196);

    // Right divider & FPK affiliation
    doc.moveTo(395, 92).lineTo(395, 218).lineWidth(1).strokeColor('#E5E0D8').stroke();

    doc.roundedRect(415, 106, 100, 44, 8).fillAndStroke('#FFFFFF', '#E5E0D8');
    if (fpkLogoBuf) {
      doc.image(fpkLogoBuf, 423, 112, { fit: [84, 32], align: 'center', valign: 'center' });
    }
    doc
      .fillColor('#525B6C')
      .font('Courier')
      .fontSize(8.5)
      .text('Licence & Assurance\nFPK incluses', 405, 160, { width: 120, align: 'center' });

    // Footer (#F4EFE6)
    doc.rect(0, H - 36, W, 36).fill('#F4EFE6');
    doc.moveTo(0, H - 36).lineTo(W, H - 36).lineWidth(1).strokeColor('#E5E0D8').stroke();

    doc
      .fillColor('#525B6C')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        'Association Loi 1901 • Affiliée Fédération de Parkour (FPK) • Depuis 2009',
        22,
        H - 23
      );

    doc
      .fillColor('#141821')
      .font('Courier-Bold')
      .fontSize(9)
      .text('montpellier-parkour.com', W - 165, H - 23, { width: 143, align: 'right' });

    doc.end();
  });

  return {
    buffer,
    filename: `carte-adherent-${data.cardNumber}.pdf`,
    cardNumber: data.cardNumber,
    data,
  };
}

/**
 * Sends the deferred confirmation email with the PDF membership card attached,
 * strictly once the membership is active and paid/captured.
 */
export async function sendDeferredConfirmationWithCardIfReady(db, membershipId) {
  const row = db
    .prepare(
      `SELECT m.*, u.email AS user_email, u.first_name AS user_first_name, cg.name AS group_name
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       JOIN course_groups cg ON cg.id = m.group_id
       WHERE m.id = ?`
    )
    .get(membershipId);

  if (!row || !isMembershipCardEligible(row) || row.confirmation_card_sent_at) {
    return { sent: false };
  }

  const generated = await generateMembershipCardPdf(db, membershipId);
  if (!generated) return { sent: false };

  const netEur = (Number(row.final_price_cents || 0) / 100).toFixed(2).replace('.', ',');
  const result = await sendTransactionalEmail({
    to: row.user_email,
    subject: `Confirmation d’inscription et carte d’adhérent - ${row.group_name}`,
    templateCode: 'membership_confirmed_with_card',
    html: renderAmpEmailHtml({
      eyebrow: 'Adhésion validée',
      title: 'Votre inscription est définitivement validée !',
      bodyHtml: `<p>Bonjour <strong>${escapeHtml(row.user_first_name || generated.data.firstName)}</strong>,</p>
<p>Votre dossier et vos justificatifs ont été validés par l’équipe. Votre adhésion à l’<strong>Association Montpellier Parkour</strong> pour <strong>${escapeHtml(
        generated.data.fullName
      )}</strong> (<strong>${escapeHtml(row.group_name)}</strong>, saison ${escapeHtml(
        row.season
      )}) est désormais <strong>définitivement confirmée</strong> (montant réglé : <strong>${netEur} €</strong>).</p>
${renderEmailNoticeBox({
  tone: 'success',
  title: `Carte d’adhérent n° ${escapeHtml(generated.cardNumber)}`,
  bodyHtml:
    'Votre <strong>carte d’adhérent nominative (PDF)</strong> est jointe à cet e-mail. Elle reste également téléchargeable à tout moment depuis votre Espace Membre.',
})}
<p>À très bientôt sur les spots de Montpellier !</p>`,
      ctaLabel: 'Accéder à mon Espace Membre',
      ctaUrl: '/espace-membre',
    }),
    attachments: [
      {
        filename: generated.filename,
        content: generated.buffer,
        contentType: 'application/pdf',
      },
    ],
  });

  if (result.status !== 'failed') {
    db.prepare(`UPDATE memberships SET confirmation_card_sent_at = datetime('now') WHERE id = ?`).run(
      membershipId
    );
  }
  return { sent: result.status !== 'failed', result, cardNumber: generated.cardNumber };
}
