import { Router } from 'express';
import { getDb, getSetting } from '../db.js';

const router = Router();

const AMP_TEAM = [
  { name: 'Théo', role: 'Président & Encadrant', bio: 'Traceur depuis les débuts, coordination générale et encadrement avancé.' },
  { name: 'Floriane', role: 'Trésorière', bio: 'Gestion financière, adhésions Pass’Sport & Coup de Pouce, comptabilité associative.' },
  { name: 'Manon', role: 'Secrétaire', bio: 'Suivi des dossiers adhérents, licences FPK et communication membre.' },
  { name: 'Mehdi', role: 'Responsable Encadrants & Coach', bio: 'Coordination pédagogique, sécurité et progression technique.' },
  { name: 'Maix', role: 'Encadrant', bio: 'Sessions extérieures et apprentissage des fondamentaux.' },
  { name: 'Evane', role: 'Encadrant', bio: 'Accompagnement jeunes et fluidité urbaine.' },
  { name: 'Louis', role: 'Encadrant', bio: 'Technique franchissement et préparation physique.' },
  { name: 'Simon', role: 'Encadrant', bio: 'Séances indoor et perfectionnement technique.' },
];

router.get('/overview', (_req, res) => {
  const db = getDb();

  const courseGroups = db
    .prepare('SELECT * FROM course_groups ORDER BY id ASC')
    .all()
    .map((g) => ({
      ...g,
      schedule: JSON.parse(g.schedule_json),
    }));

  const upcomingEvents = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM event_registrations r
               WHERE r.event_id = e.id AND r.status IN ('confirmed', 'pending_payment')) AS reserved_count
       FROM events e
       WHERE e.active = 1
       ORDER BY e.start_date ASC
       LIMIT 6`
    )
    .all()
    .map((e) => ({
      ...e,
      spots_remaining: Math.max(0, e.capacity - e.reserved_count),
    }));

  const products = db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY id ASC').all();
  const variants = db.prepare('SELECT * FROM product_variants ORDER BY id ASC').all();
  const variantsByProduct = new Map();
  for (const v of variants) {
    if (!variantsByProduct.has(v.product_id)) {
      variantsByProduct.set(v.product_id, []);
    }
    variantsByProduct.get(v.product_id).push(v);
  }

  const featuredProducts = products.map((p) => ({
    ...p,
    variants: variantsByProduct.get(p.id) || [],
  }));

  res.json({
    association: {
      name: 'Association Montpellier Parkour',
      shortName: 'AMP',
      founded: 2009,
      affiliation: 'Fédération de Parkour (FPK)',
      status: 'Association loi 1901 - 100 % bénévole',
      values: ['Entraide', 'Dépassement', 'Partage', 'Respect'],
      gymAddress: 'Palais Universitaire des sports, 1243 Av. du Pic Saint-Loup, Montpellier',
    },
    team: AMP_TEAM,
    course_groups: courseGroups,
    upcoming_events: upcomingEvents,
    featured_products: featuredProducts,
    settings: {
      current_season: getSetting('current_season', '2026-2027'),
      stripe_pass_fees: getSetting('stripe_pass_fees', '0') === '1',
    },
  });
});

export default router;
