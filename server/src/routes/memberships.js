import { Router } from 'express';
import { getDb, getSetting } from '../db.js';
import { authenticate, userHasAnyRole } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/error.js';
import { calculateMembershipPricing } from '../lib/pricing.js';
import { createCheckoutSession, fulfillCheckoutSession } from '../lib/stripe.js';
import { validateGroupAgeEligibility } from '../lib/ageRules.js';
import { escapeHtml, renderAmpEmailHtml, renderEmailNoticeBox, sendTransactionalEmail } from '../lib/brevo.js';
import { generateMembershipCardPdf, isMembershipCardEligible } from '../lib/membershipCard.js';

const router = Router();

router.use(authenticate);

function parseJsonSafe(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function parseBooleanFlag(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') {
    return defaultValue ? 1 : 0;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value ? 1 : 0;
  const str = String(value).trim().toLowerCase();
  if (['false', '0', 'no', 'non'].includes(str)) return 0;
  if (['true', '1', 'yes', 'oui'].includes(str)) return 1;
  return Boolean(value) ? 1 : 0;
}

export function normalizeBirthDate(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new AppError(400, 'Date de naissance invalide (format attendu AAAA-MM-JJ).');
  }
  return value;
}

export function normalizeHealthQuestionnaireJson(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(parsed);
    } catch {
      throw new AppError(400, 'Le questionnaire de santé (JSON) est invalide.');
    }
  }
  if (typeof raw === 'object') {
    return JSON.stringify(raw);
  }
  throw new AppError(400, 'Le questionnaire de santé doit être un objet ou une chaîne JSON valide.');
}

/**
 * Format a membership database row for clean JSON API output.
 */
export function formatMembershipRow(row) {
  if (!row) return null;
  return {
    ...row,
    image_rights_accepted: Boolean(row.image_rights_accepted),
    is_adult_practitioner: Boolean(row.is_adult_practitioner),
    birth_date: row.birth_date || null,
    health_questionnaire_json: row.health_questionnaire_json || null,
    health_questionnaire: parseJsonSafe(row.health_questionnaire_json, null),
    ...(row.schedule_json !== undefined
      ? { schedule: parseJsonSafe(row.schedule_json, []) }
      : {}),
  };
}

function attachDocuments(db, memberships) {
  if (!memberships.length) return [];
  const ids = memberships.map((m) => m.id);
  const docs = db
    .prepare(
      `SELECT id, membership_id, user_id, doc_type, original_name, status, review_note, reviewed_by, reviewed_at, created_at
       FROM documents
       WHERE membership_id IN (${ids.map(() => '?').join(',')})
       ORDER BY id ASC`
    )
    .all(...ids);

  const byMembership = new Map();
  for (const d of docs) {
    if (!byMembership.has(d.membership_id)) {
      byMembership.set(d.membership_id, []);
    }
    byMembership.get(d.membership_id).push({
      ...d,
      file_url: `/api/documents/${d.id}/file`,
    });
  }

  return memberships.map((m) => ({
    ...formatMembershipRow(m),
    documents: byMembership.get(m.id) || [],
  }));
}

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.*,
              cg.slug AS group_slug,
              cg.name AS group_name,
              cg.age_category,
              cg.level,
              cg.schedule_json,
              mi.first_name AS minor_first_name,
              mi.last_name AS minor_last_name,
              mi.birth_date AS minor_birth_date,
              mi.gender AS minor_gender,
              mi.parent_relationship AS minor_parent_relationship,
              mi.emergency_contact_name AS minor_emergency_contact_name,
              mi.emergency_contact_phone AS minor_emergency_contact_phone,
              mi.emergency_contact_relationship AS minor_emergency_contact_relationship
       FROM memberships m
       JOIN course_groups cg ON cg.id = m.group_id
       LEFT JOIN minors mi ON mi.id = m.minor_id
       WHERE m.user_id = ?
       ORDER BY m.created_at DESC, m.id DESC`
    )
    .all(req.user.id);

  res.json({ memberships: attachDocuments(db, rows) });
});

router.post(
  '/apply',
  asyncHandler(async (req, res) => {
    const groupId = Number(req.body?.group_id);
    const minorId =
      req.body?.minor_id !== undefined && req.body?.minor_id !== null && req.body?.minor_id !== ''
        ? Number(req.body.minor_id)
        : null;
    const promoCode = req.body?.promo_code ? String(req.body.promo_code).trim().toUpperCase() : null;
    const passSportCode = req.body?.pass_sport_code
      ? String(req.body.pass_sport_code).trim().toUpperCase()
      : null;
    const season = String(req.body?.season || getSetting('current_season', '2026-2027')).trim();
    const imageRightsRaw =
      req.body?.image_rights_accepted !== undefined
        ? req.body.image_rights_accepted
        : req.body?.droit_image_consent;
    const imageRightsAccepted = parseBooleanFlag(imageRightsRaw, true);
    const isAdultPractitioner = parseBooleanFlag(req.body?.is_adult_practitioner, false);
    const birthDate = normalizeBirthDate(req.body?.birth_date);
    const healthRaw =
      req.body?.health_questionnaire_json !== undefined
        ? req.body.health_questionnaire_json
        : req.body?.health_questionnaire !== undefined
        ? req.body.health_questionnaire
        : req.body?.health_questionnaire_answers;
    const healthQuestionnaireJson = normalizeHealthQuestionnaireJson(healthRaw);

    if (!groupId) {
      throw new AppError(400, 'Le groupe de cours est obligatoire.');
    }

    const db = getDb();
    const activeCampaign =
      db.prepare('SELECT * FROM membership_campaigns WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get() ||
      db.prepare('SELECT * FROM membership_campaigns WHERE season = ? LIMIT 1').get(season) ||
      null;

    if (activeCampaign) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const afterOpen = !activeCampaign.opens_at || todayIso >= activeCampaign.opens_at;
      const beforeClose = !activeCampaign.closes_at || todayIso <= activeCampaign.closes_at;
      if (activeCampaign.status !== 'open' || !afterOpen || !beforeClose) {
        throw new AppError(
          403,
          `Les adhésions pour la ${activeCampaign.label} sont actuellement fermées.`
        );
      }
    }

    const rawGender = String(req.body?.gender || '').trim().toLowerCase();
    const gender = ['homme', 'femme', 'autre'].includes(rawGender) ? rawGender : null;

    const group = db.prepare('SELECT * FROM course_groups WHERE id = ?').get(groupId);
    if (!group) {
      throw new AppError(404, 'Groupe de cours introuvable.');
    }

    let minor = null;
    if (minorId !== null) {
      minor = db.prepare('SELECT * FROM minors WHERE id = ?').get(minorId);
      if (!minor) {
        throw new AppError(404, 'Profil mineur introuvable.');
      }
      if (minor.parent_user_id !== req.user.id) {
        throw new AppError(403, 'Ce profil mineur ne vous appartient pas.');
      }
    }

    const effectiveBirthDate = minor ? minor.birth_date : birthDate;
    const ageCheck = validateGroupAgeEligibility(effectiveBirthDate, group.age_category);
    if (!ageCheck.allowed) {
      return res.status(400).json({
        error: ageCheck.reason,
        code: 'AGE_GROUP_MISMATCH',
        expected_age_category: ageCheck.expectedCategory,
      });
    }

    const rawParentRelationship =
      req.body?.parent_relationship !== undefined
        ? String(req.body.parent_relationship || '').trim() || null
        : null;
    const rawEmergencyName =
      req.body?.emergency_contact_name !== undefined
        ? String(req.body.emergency_contact_name || '').trim() || null
        : null;
    const rawEmergencyPhone =
      req.body?.emergency_contact_phone !== undefined
        ? String(req.body.emergency_contact_phone || '').trim() || null
        : null;
    const rawEmergencyRelationship =
      req.body?.emergency_contact_relationship !== undefined
        ? String(req.body.emergency_contact_relationship || '').trim() || null
        : null;
    const parentRelationship = rawParentRelationship || minor?.parent_relationship || null;
    const emergencyContactName = rawEmergencyName || minor?.emergency_contact_name || null;
    const emergencyContactPhone = rawEmergencyPhone || minor?.emergency_contact_phone || null;
    const emergencyContactRelationship =
      rawEmergencyRelationship || minor?.emergency_contact_relationship || null;

    const effectiveSeasonCheck = activeCampaign?.season || season;
    const duplicate = minorId === null
      ? db
          .prepare(
            `SELECT id FROM memberships
             WHERE user_id = ? AND minor_id IS NULL AND season = ? AND status != 'rejected'`
          )
          .get(req.user.id, effectiveSeasonCheck)
      : db
          .prepare(
            `SELECT id FROM memberships
             WHERE user_id = ? AND minor_id = ? AND season = ? AND status != 'rejected'`
          )
          .get(req.user.id, minorId, effectiveSeasonCheck);

    if (duplicate) {
      throw new AppError(409, 'Une adhésion existe déjà pour cette personne sur cette saison.');
    }

    const includeTshirt = parseBooleanFlag(req.body?.include_tshirt, false);
    const tshirtSize = includeTshirt && req.body?.tshirt_size
      ? String(req.body.tshirt_size).trim().slice(0, 10)
      : null;

    let configuredOptions = [
      { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: Number(getSetting('tshirt_option_price_cents', '2000')), has_sizes: true, active: true },
    ];
    const rawOpts = getSetting('calculator_options_json', '');
    if (rawOpts) {
      try {
        const parsed = JSON.parse(rawOpts);
        if (Array.isArray(parsed)) configuredOptions = parsed;
      } catch {}
    }

    const selectedOptionIds = Array.isArray(req.body?.selected_option_ids)
      ? req.body.selected_option_ids.map((id) => String(id))
      : [];
    let optionsPriceCents = 0;
    const selectedOptionsSnapshot = [];
    if (selectedOptionIds.length > 0) {
      for (const opt of configuredOptions) {
        if (opt.active !== false && selectedOptionIds.includes(opt.id)) {
          optionsPriceCents += Math.max(0, Number(opt.price_cents) || 0);
          selectedOptionsSnapshot.push({
            id: opt.id,
            label: opt.label,
            price_cents: opt.price_cents,
            size: opt.has_sizes ? (req.body?.tshirt_size || 'M') : null,
          });
        }
      }
    } else if (includeTshirt) {
      optionsPriceCents = Math.max(0, Number(getSetting('tshirt_option_price_cents', '2000')) || 2000);
      selectedOptionsSnapshot.push({
        id: 'tshirt-amp',
        label: 'T-shirt officiel AMP',
        price_cents: optionsPriceCents,
        size: tshirtSize || 'M',
      });
    }

    const pricing = calculateMembershipPricing({
      group: {
        ...group,
        annual_price_cents: Number(group.annual_price_cents || 0) + optionsPriceCents,
      },
      userId: req.user.id,
      passSportCode,
      promoCode,
    });

    const effectiveSeason = activeCampaign?.season || season;
    const campaignId = activeCampaign?.id || null;

    if (gender) {
      if (minorId !== null) {
        db.prepare('UPDATE minors SET gender = ? WHERE id = ? AND parent_user_id = ?').run(
          gender,
          minorId,
          req.user.id
        );
      } else {
        db.prepare('UPDATE users SET gender = ? WHERE id = ?').run(gender, req.user.id);
      }
    }
    if (minorId === null && birthDate) {
      db.prepare('UPDATE users SET birth_date = ? WHERE id = ?').run(birthDate, req.user.id);
    }

    const info = db
      .prepare(
        `INSERT INTO memberships (
           user_id, minor_id, group_id, campaign_id, season, gender, status,
           base_price_cents, discount_cents, stripe_fee_cents, final_price_cents,
           promo_code, pass_sport_code,
           image_rights_accepted, is_adult_practitioner, birth_date,
           parent_relationship, emergency_contact_name, emergency_contact_phone,
           emergency_contact_relationship, health_questionnaire_json,
           include_tshirt, tshirt_size, selected_options_json
         ) VALUES (?, ?, ?, ?, ?, ?, 'pending_docs', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        minorId,
        group.id,
        campaignId,
        effectiveSeason,
        gender,
        pricing.base_price_cents,
        pricing.discount_cents,
        pricing.stripe_fee_cents,
        pricing.final_price_cents,
        promoCode,
        passSportCode,
        imageRightsAccepted,
        isAdultPractitioner,
        birthDate,
        parentRelationship,
        emergencyContactName,
        emergencyContactPhone,
        emergencyContactRelationship,
        healthQuestionnaireJson,
        includeTshirt || selectedOptionIds.includes('tshirt-amp') ? 1 : 0,
        tshirtSize,
        JSON.stringify(selectedOptionsSnapshot)
      );

    const row = db
      .prepare(
        `SELECT m.*,
                cg.slug AS group_slug,
                cg.name AS group_name,
                cg.age_category,
                cg.level,
                cg.schedule_json,
                mi.first_name AS minor_first_name,
                mi.last_name AS minor_last_name,
                mi.birth_date AS minor_birth_date,
                mi.gender AS minor_gender,
                mi.parent_relationship AS minor_parent_relationship,
                mi.emergency_contact_name AS minor_emergency_contact_name,
                mi.emergency_contact_phone AS minor_emergency_contact_phone,
                mi.emergency_contact_relationship AS minor_emergency_contact_relationship
         FROM memberships m
         JOIN course_groups cg ON cg.id = m.group_id
         LEFT JOIN minors mi ON mi.id = m.minor_id
         WHERE m.id = ?`
      )
      .get(info.lastInsertRowid);

    if (req.user?.email) {
      const hasAidsOrHold = Boolean(passSportCode || promoCode || pricing.discount_cents > 0);
      const holdEur = ((pricing.base_price_cents + pricing.stripe_fee_cents) / 100).toFixed(2).replace('.', ',');
      const netEur = (pricing.final_price_cents / 100).toFixed(2).replace('.', ',');
      await sendTransactionalEmail({
        to: req.user.email,
        subject: `Dossier pris en compte - ${group.name} (Saison ${effectiveSeason})`,
        templateCode: 'membership_application',
        html: renderAmpEmailHtml({
          eyebrow: `Saison ${effectiveSeason}`,
          title: 'Votre dossier est pris en compte et en cours de révision',
          bodyHtml: `<p>Bonjour <strong>${escapeHtml(req.user.first_name || '')}</strong>,</p>
<p>Nous vous confirmons que votre dossier d’adhésion pour le groupe <strong>${escapeHtml(
            group.name
          )}</strong> (saison ${escapeHtml(
            effectiveSeason
          )}) a bien été pris en compte et transmis à l’équipe de l’association pour révision.</p>
${
  hasAidsOrHold
    ? renderEmailNoticeBox({
        tone: 'info',
        title: `Empreinte bancaire temporaire : ${holdEur} €`,
        bodyHtml: `Une <strong>empreinte bancaire de ${holdEur} €</strong> est effectuée (sans débit immédiat) le temps que l’équipe de l’association vérifie vos pièces justificatives et vos aides éventuelles.<br/>Cette empreinte sera ensuite révisée et validée en fonction de vos justificatifs pour un prélèvement final de <strong>${netEur} €</strong>. Dès validation complète, vous recevrez votre confirmation d’inscription accompagnée de votre <strong>carte d’adhérent en PDF</strong>.`,
      })
    : `<p>Montant de l’adhésion : <strong>${netEur} €</strong>. Dès que vos pièces justificatives et votre règlement seront validés par l’équipe bénévole, vous recevrez votre confirmation d’inscription définitive accompagnée de votre <strong>carte d’adhérent nominative en PDF</strong>.</p>`
}`,
          ctaLabel: 'Suivre mon dossier',
          ctaUrl: '/espace-membre',
        }),
      });
    }

    res.status(201).json({
      membership: attachDocuments(db, [row])[0],
      pricing,
    });
  })
);

router.get(
  '/:id/card',
  asyncHandler(async (req, res) => {
    const membershipId = Number(req.params.id);
    if (!membershipId || !Number.isInteger(membershipId)) {
      throw new AppError(400, 'Identifiant d’adhésion invalide.');
    }

    const db = getDb();
    const membership = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membershipId);
    if (!membership) {
      throw new AppError(404, 'Adhésion introuvable.');
    }

    if (
      membership.user_id !== req.user.id &&
      !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire', 'tresorier')
    ) {
      throw new AppError(403, 'Accès refusé à cette carte d’adhérent.');
    }

    if (!isMembershipCardEligible(membership)) {
      throw new AppError(
        409,
        'La carte d’adhérent n’est disponible qu’une fois l’adhésion validée et le paiement confirmé.'
      );
    }

    const generated = await generateMembershipCardPdf(db, membershipId);
    if (!generated) {
      throw new AppError(404, 'Impossible de générer la carte d’adhérent.');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${generated.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(generated.buffer);
  })
);

router.post(
  '/:id/checkout',
  asyncHandler(async (req, res) => {
    const membershipId = Number(req.params.id);
    const db = getDb();

    const membership = db
      .prepare(
        `SELECT m.*, cg.name AS group_name
         FROM memberships m
         JOIN course_groups cg ON cg.id = m.group_id
         WHERE m.id = ?`
      )
      .get(membershipId);

    if (!membership) {
      throw new AppError(404, 'Adhésion introuvable.');
    }
    if (membership.user_id !== req.user.id && !userHasAnyRole(req.user, 'administrateur', 'president', 'secretaire')) {
      throw new AppError(403, 'Accès refusé à cette adhésion.');
    }
    if (membership.status === 'active') {
      throw new AppError(409, 'Cette adhésion est déjà active.');
    }
    if (membership.status === 'rejected') {
      throw new AppError(400, 'Cette adhésion a été refusée.');
    }

    const hasAidToVerify = Boolean(
      membership.discount_cents > 0 || membership.pass_sport_code || membership.promo_code
    );

    if (membership.final_price_cents === 0 && !hasAidToVerify) {
      const fulfilled = await fulfillCheckoutSession({
        type: 'membership',
        entityId: membership.id,
        sessionId: 'free_0',
      });
      return res.json({
        mode: 'free',
        activated: true,
        membership: formatMembershipRow(fulfilled.membership),
      });
    }

    const holdAmountCents = hasAidToVerify
      ? Number(membership.base_price_cents || 0) + Number(membership.stripe_fee_cents || 0)
      : Number(membership.final_price_cents || 0);

    const checkout = await createCheckoutSession({
      type: 'membership',
      entityId: membership.id,
      title: hasAidToVerify
        ? `Empreinte Adhésion AMP ${membership.season} - ${membership.group_name}`
        : `Adhésion AMP ${membership.season} - ${membership.group_name}`,
      description: hasAidToVerify
        ? 'Empreinte bancaire uniquement (valable 7 jours max). Le montant réduit après aides sera validé et prélevé une fois votre dossier approuvé par l’équipe AMP.'
        : 'Cotisation annuelle, assurance et licence FPK incluses.',
      amountCents: holdAmountCents,
      captureMethod: hasAidToVerify ? 'manual' : 'automatic',
      customerEmail: req.user.email,
      successPath: `/espace-membre?payment=success&membership_id=${membership.id}`,
      cancelPath: `/espace-membre?payment=cancelled&membership_id=${membership.id}`,
    });

    db.prepare(
      `UPDATE memberships
       SET stripe_session_id = ?,
           hold_amount_cents = ?,
           capture_status = ?
       WHERE id = ?`
    ).run(
      checkout.sessionId,
      hasAidToVerify ? holdAmountCents : 0,
      hasAidToVerify ? 'pending_auth' : 'none',
      membership.id
    );

    const updated = db.prepare('SELECT * FROM memberships WHERE id = ?').get(membership.id);

    res.json({
      ...checkout,
      membership: formatMembershipRow(updated),
    });
  })
);

export default router;
