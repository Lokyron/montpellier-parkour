import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { getDb, initDb, closeDb } from './db.js';
import { DEFAULT_SITE_CONTENT } from './lib/siteContent.js';

function nextDateForWeekday(targetWeekday, offsetWeeks = 0) {
  // targetWeekday: 0 = Sun, 1 = Mon, ..., 6 = Sat
  const now = new Date();
  const current = now.getDay();
  let diff = (targetWeekday - current + 7) % 7;
  if (diff === 0) diff = 7;
  const date = new Date(now);
  date.setDate(now.getDate() + diff + offsetWeeks * 7);
  return date.toISOString().slice(0, 10);
}

function daysFromNow(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Idempotently seed AMP demo users, course groups, sessions, events, shop products,
 * promo codes, and default settings.
 */
export function seedDatabase() {
  const db = getDb();

  const tx = db.transaction(() => {
    // 1. Default settings
    const insertSetting = db.prepare(
      'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)'
    );
    insertSetting.run('stripe_pass_fees', '0');
    insertSetting.run('current_season', '2026-2027');
    insertSetting.run('site_content', JSON.stringify(DEFAULT_SITE_CONTENT));

    // 1b. Default active membership campaign
    const existingCampaign = db
      .prepare('SELECT id FROM membership_campaigns WHERE season = ?')
      .get('2026-2027');
    if (!existingCampaign) {
      db.prepare(
        `INSERT INTO membership_campaigns (season, label, opens_at, closes_at, status, is_active)
         VALUES (?, ?, ?, ?, 'open', 1)`
      ).run('2026-2027', 'Saison 2026-2027', '2026-06-01', '2027-06-30');
    }
    db.prepare(
      `UPDATE memberships
       SET campaign_id = (SELECT id FROM membership_campaigns WHERE membership_campaigns.season = memberships.season LIMIT 1)
       WHERE campaign_id IS NULL`
    ).run();

    // Remove legacy demo / test member accounts if present (cascades to their minors/memberships)
    db.prepare(
      "DELETE FROM users WHERE email IN ('membre.demo@montpellier-parkour.fr', 'coach.admin@montpellier-parkour.fr', 'membre@montpellier-parkour.com')"
    ).run();

    // Migrate legacy placeholder admin email to Théo's real email if not yet migrated
    const hasRealTheo = db.prepare('SELECT id FROM users WHERE email = ?').get('theo.caffin@gmail.com');
    if (!hasRealTheo) {
      db.prepare('UPDATE users SET email = ? WHERE email = ?').run(
        'theo.caffin@gmail.com',
        'admin@montpellier-parkour.com'
      );
    }

    // 2. Team & initial accounts (password read from SEED_PASSWORD or randomly generated)
    const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const seedPassword = process.env.SEED_PASSWORD || crypto.randomBytes(18).toString('base64url');
    const passwordHash = bcrypt.hashSync(seedPassword, 10);
    const demoUsers = [
      {
        email: 'theo.caffin@gmail.com',
        first_name: 'Théo',
        last_name: 'Caffin',
        phone: '0612345601',
        role: 'administrateur',
        roles_json: JSON.stringify(['administrateur', 'president', 'encadrant']),
        avatar_url: '/assets/official/team-theo.webp',
        team_title: 'Président & Encadrant',
        parkour_since: 'Pratique le parkour depuis 2012 (14 ans)',
        team_bio: 'Président de l’AMP et encadrant sur les groupes +15 ans. Passionné par les grands tracés urbains, la transmission et le développement de la communauté montpelliéraine.',
      },
      {
        email: 'secretaire@montpellier-parkour.com',
        first_name: 'Manon',
        last_name: 'Laurent',
        phone: '0612345602',
        role: 'secretaire',
        avatar_url: '/assets/official/team-manon.webp',
        team_title: 'Secrétaire',
        parkour_since: 'Pratique le parkour depuis 2018 (8 ans)',
        team_bio: 'Secrétaire de l’association : suivi des licences FPK, inscriptions, relation avec les familles et organisation des événements associatifs.',
      },
      {
        email: 'tresoriere@montpellier-parkour.com',
        first_name: 'Floriane',
        last_name: 'Moreau',
        phone: '0612345603',
        role: 'tresorier',
        roles_json: JSON.stringify(['tresorier']),
        avatar_url: '/assets/official/team-floriane.webp',
        team_title: 'Trésorière',
        parkour_since: 'Pratique le parkour depuis 2017 (9 ans)',
        team_bio: 'Trésorière de l’AMP. Gère le budget, les subventions, le suivi Pass’Sport / Coup de Pouce Jeune et les projets de déplacements.',
      },
      {
        email: 'coach@montpellier-parkour.com',
        first_name: 'Mehdi',
        last_name: 'Benali',
        phone: '0612345604',
        role: 'encadrant',
        avatar_url: '/assets/official/team-mehdi.webp',
        team_title: 'Responsable encadrants / Coach',
        parkour_since: 'Pratique le parkour depuis 2014 (12 ans)',
        team_bio: 'Coordinateur pédagogique et coach principal. Veille à la sécurité, à la progression technique et à la formation continue des encadrants bénévoles.',
      },
      {
        email: 'maix@montpellier-parkour.com',
        first_name: 'Maix',
        last_name: 'AMP',
        phone: '0612345606',
        role: 'encadrant',
        avatar_url: '/assets/official/team-maix.webp',
        team_title: 'Encadrant',
        parkour_since: 'Pratique le parkour depuis 2016 (10 ans)',
        team_bio: 'Encadrant terrain sur les sessions extérieures. Spécialiste des sauts de précision, de l’équilibre et de la lecture d’obstacles en milieu urbain.',
      },
      {
        email: 'evane@montpellier-parkour.com',
        first_name: 'Evane',
        last_name: 'AMP',
        phone: '0612345607',
        role: 'encadrant',
        avatar_url: '/assets/official/team-evane.webp',
        team_title: 'Encadrante',
        parkour_since: 'Pratique le parkour depuis 2019 (7 ans)',
        team_bio: 'Encadrante auprès des jeunes et des débutants. Met l’accent sur la fluidité, la confiance en soi et l’entraide au sein du groupe.',
      },
      {
        email: 'louis@montpellier-parkour.com',
        first_name: 'Louis',
        last_name: 'AMP',
        phone: '0612345608',
        role: 'encadrant',
        avatar_url: '/assets/official/team-louis.webp',
        team_title: 'Encadrant',
        parkour_since: 'Pratique le parkour depuis 2017 (9 ans)',
        team_bio: 'Encadrant passionné par le franchissement rapide, la préparation physique fonctionnelle et les réceptions maîtrisées.',
      },
      {
        email: 'simon@montpellier-parkour.com',
        first_name: 'Simon',
        last_name: 'AMP',
        phone: '0612345609',
        role: 'encadrant',
        avatar_url: '/assets/official/team-simon.webp',
        team_title: 'Encadrant',
        parkour_since: 'Pratique le parkour depuis 2018 (8 ans)',
        team_bio: 'Encadrant sur les créneaux indoor et extérieur, avec une approche ludique axée sur la créativité et le dépassement de soi.',
      },
    ];

    if (userCount === 0) {
      const insertUser = db.prepare(
        `INSERT OR IGNORE INTO users (email, password_hash, first_name, last_name, phone, role, roles_json, avatar_url, team_title)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const u of demoUsers) {
        const rolesJson = u.roles_json || JSON.stringify([u.role]);
        insertUser.run(u.email, passwordHash, u.first_name, u.last_name, u.phone, u.role, rolesJson, u.avatar_url || null, u.team_title || null);
      }
    }
    // Backfill avatar_url / team_title / parkour_since / team_bio only if NULL on existing seeded accounts
    const backfillTeamMeta = db.prepare(
      `UPDATE users
       SET avatar_url = COALESCE(avatar_url, ?),
           team_title = COALESCE(team_title, ?),
           parkour_since = COALESCE(parkour_since, ?),
           team_bio = COALESCE(team_bio, ?)
       WHERE email = ?`
    );
    for (const u of demoUsers) {
      if (u.avatar_url || u.team_title || u.parkour_since || u.team_bio) {
        backfillTeamMeta.run(
          u.avatar_url || null,
          u.team_title || null,
          u.parkour_since || null,
          u.team_bio || null,
          u.email
        );
      }
    }
    // 3. Course groups (real AMP catalog from BRIEF.md)
    const groups = [
      {
        slug: '10-14-debutant',
        name: '10-14 ans Débutant',
        age_category: '10-14',
        level: 'debutant',
        annual_price_cents: 18000,
        description:
          'Découverte sécurisée des fondamentaux du Parkour (sauts, réceptions, franchissements, équilibre). Inclut adhésion, assurance, licence FPK et t-shirt AMP.',
        schedule_json: JSON.stringify([
          {
            day: 'Mercredi',
            start: '17:00',
            end: '18:30',
            location_type: 'outdoor',
            location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
          },
          {
            day: 'Samedi',
            start: '09:30',
            end: '11:00',
            location_type: 'outdoor',
            location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
          },
        ]),
      },
      {
        slug: '10-14-avance',
        name: '10-14 ans Avancé',
        age_category: '10-14',
        level: 'avance',
        annual_price_cents: 18000,
        description:
          'Perfectionnement technique, fluidité de déplacement et entraînement en gymnase équipé + extérieur. Inclut adhésion, assurance, licence FPK et t-shirt AMP.',
        schedule_json: JSON.stringify([
          {
            day: 'Jeudi',
            start: '20:00',
            end: '21:00',
            location_type: 'indoor',
            location: 'Palais Universitaire des sports, 1243 Av. du Pic Saint-Loup',
          },
          {
            day: 'Samedi',
            start: '11:00',
            end: '12:30',
            location_type: 'outdoor',
            location: 'Extérieur - Arrêt de tram communiqué via l’espace membre / application',
          },
        ]),
      },
      {
        slug: '15-debutant',
        name: '+15 ans Débutant',
        age_category: '15+',
        level: 'debutant',
        annual_price_cents: 16000,
        description:
          'Initiation ados et adultes au Parkour urbain : renforcement, technique de franchissement et dépassement de soi. Inclut adhésion, assurance, licence FPK et t-shirt AMP.',
        schedule_json: JSON.stringify([
          {
            day: 'Mardi',
            start: '18:30',
            end: '20:00',
            location_type: 'outdoor',
            location: 'Extérieur - Montpellier centre / Antigone (tram)',
          },
          {
            day: 'Dimanche',
            start: '15:00',
            end: '17:00',
            summer_start: '18:00',
            summer_end: '20:00',
            note: '15h00-17h00 Hiver / 18h00-20h00 Été',
            location_type: 'outdoor',
            location: 'Extérieur - Spot annoncé le vendredi',
          },
        ]),
      },
      {
        slug: '15-avance',
        name: '+15 ans Avancé',
        age_category: '15+',
        level: 'avance',
        annual_price_cents: 18000,
        description:
          'Groupe confirmé : entraînement intensif indoor au Palais Universitaire des sports et sessions urbaines dominicales. Inclut adhésion, assurance, licence FPK et t-shirt AMP.',
        schedule_json: JSON.stringify([
          {
            day: 'Jeudi',
            start: '20:00',
            end: '22:00',
            location_type: 'indoor',
            location: 'Palais Universitaire des sports, 1243 Av. du Pic Saint-Loup',
          },
          {
            day: 'Dimanche',
            start: '15:00',
            end: '17:00',
            summer_start: '18:00',
            summer_end: '20:00',
            note: '15h00-17h00 Hiver / 18h00-20h00 Été',
            location_type: 'outdoor',
            location: 'Extérieur - Spot annoncé le vendredi',
          },
        ]),
      },
    ];

    const insertGroup = db.prepare(
      `INSERT OR IGNORE INTO course_groups
         (slug, name, age_category, level, annual_price_cents, schedule_json, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const g of groups) {
      insertGroup.run(
        g.slug,
        g.name,
        g.age_category,
        g.level,
        g.annual_price_cents,
        g.schedule_json,
        g.description
      );
    }

    const groupRows = db.prepare('SELECT id, slug FROM course_groups').all();
    const groupBySlug = Object.fromEntries(groupRows.map((g) => [g.slug, g.id]));
    const coach = db.prepare('SELECT id FROM users WHERE email = ?').get('coach@montpellier-parkour.com');
    const membre = db.prepare('SELECT id FROM users WHERE email = ?').get('membre@montpellier-parkour.com');

    // 4. Upcoming planning sessions (only insert if empty so edits persist)
    const sessionCount = db.prepare('SELECT COUNT(*) as c FROM planning_sessions').get().c;
    if (sessionCount === 0) {
      const sessions = [
        {
          group_id: groupBySlug['15-debutant'],
          title: 'Séance Mardi - Fondamentaux Passements & Sauts de Précision',
          session_date: nextDateForWeekday(2, 0),
          start_time: '18:30',
          end_time: '20:00',
          location_type: 'outdoor',
          meeting_point: 'Arrêt Tram L1/L3/L4 Rives du Lez - Antigone',
          notes: 'Prévoir bouteille d’eau et chaussures à semelle plate propre.',
        },
        {
          group_id: groupBySlug['10-14-debutant'],
          title: 'Séance Mercredi - Roulades & Franchissements',
          session_date: nextDateForWeekday(3, 0),
          start_time: '17:00',
          end_time: '18:30',
          location_type: 'outdoor',
          meeting_point: 'Arrêt Tram L1 Place de l’Europe - Port Marianne',
          notes: 'RDV 10 min avant le début du cours devant la station de tram.',
        },
        {
          group_id: groupBySlug['10-14-avance'],
          title: 'Séance Jeudi Indoor - Technique Gymnase & Barres',
          session_date: nextDateForWeekday(4, 0),
          start_time: '20:00',
          end_time: '21:00',
          location_type: 'indoor',
          meeting_point: 'Palais Universitaire des sports - 1243 Av. du Pic Saint-Loup',
          notes: 'Chaussures de salle propres obligatoires pour le praticable.',
        },
        {
          group_id: groupBySlug['15-avance'],
          title: 'Séance Jeudi Indoor - Perfectionnement & Enchaînements',
          session_date: nextDateForWeekday(4, 0),
          start_time: '20:00',
          end_time: '22:00',
          location_type: 'indoor',
          meeting_point: 'Palais Universitaire des sports - 1243 Av. du Pic Saint-Loup',
          notes: 'Travail spécifique sauts de chat, tic-tac et fluidité.',
        },
        {
          group_id: groupBySlug['10-14-debutant'],
          title: 'Séance Samedi - Parcours Urbain Antigone',
          session_date: nextDateForWeekday(6, 0),
          start_time: '09:30',
          end_time: '11:00',
          location_type: 'outdoor',
          meeting_point: 'Arrêt Tram L1/L2 Comédie - Esplanade Charles-de-Gaulle',
          notes: 'Session extérieure, coupe-vent conseillé.',
        },
        {
          group_id: groupBySlug['10-14-avance'],
          title: 'Séance Samedi - Parcours Technique & Sauts',
          session_date: nextDateForWeekday(6, 0),
          start_time: '11:00',
          end_time: '12:30',
          location_type: 'outdoor',
          meeting_point: 'Arrêt Tram L1 Antigone - Place du Nombre d’Or',
          notes: 'Enchaînements chronométrés et défis précision.',
        },
        {
          group_id: groupBySlug['15-debutant'],
          title: 'Session Dimanche - Exploration Urbaine',
          session_date: nextDateForWeekday(0, 0),
          start_time: '15:00',
          end_time: '17:00',
          location_type: 'outdoor',
          meeting_point: 'Arrêt Tram L1/L2 Corum - Esplanade',
          notes: 'Horaires hiver (15h-17h). Ouvert aux +15 ans.',
        },
        {
          group_id: groupBySlug['15-avance'],
          title: 'Session Dimanche - Lignes Longues & Renforcement',
          session_date: nextDateForWeekday(0, 0),
          start_time: '15:00',
          end_time: '17:00',
          location_type: 'outdoor',
          meeting_point: 'Arrêt Tram L1/L3 Moularès - Hôtel de Ville',
          notes: 'Préparation physique spécifique en fin de séance.',
        },
      ];

      const insertSession = db.prepare(
        `INSERT INTO planning_sessions
           (group_id, title, session_date, start_time, end_time, location_type, meeting_point, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of sessions) {
        insertSession.run(
          s.group_id,
          s.title,
          s.session_date,
          s.start_time,
          s.end_time,
          s.location_type,
          s.meeting_point,
          s.notes,
          coach?.id || null
        );
      }
    }

    // 5. Sample events
    const events = [
      {
        slug: 'stage-vacances-decouverte-7-14',
        title: 'Stage Vacances Découverte 7-14 ans',
        event_type: 'stage',
        description:
          'Trois jours immersifs pendant les vacances scolaires pour découvrir le Parkour en sécurité : jeux moteurs, équilibre, sauts et parcours d’obstacles avec nos encadrants diplômés.',
        image_url: '/assets/official/activite-initiation.webp',
        start_date: daysFromNow(21),
        end_date: daysFromNow(23),
        location: 'Palais Universitaire des sports & Esplanade Antigone',
        capacity: 24,
        price_member_cents: 4500,
        price_non_member_cents: 6000,
        family_discount_percent: 15,
        requires_authorization: 1,
      },
      {
        slug: 'sortie-inter-clubs',
        title: 'Sortie Inter-clubs Grand Sud',
        event_type: 'evenement_special',
        description:
          'Journée de rassemblement avec les associations de Parkour de Toulouse, Nîmes et Marseille sur les meilleurs spots de Montpellier.',
        image_url: '/assets/official/activite-demo.webp',
        start_date: daysFromNow(35),
        end_date: daysFromNow(35),
        location: 'Antigone & Rives du Lez - Montpellier',
        capacity: 50,
        price_member_cents: 1500,
        price_non_member_cents: 2500,
        family_discount_percent: 10,
        requires_authorization: 0,
      },
      {
        slug: 'voyage-amp',
        title: 'Voyage AMP - Lisses & Évry (Berceau du Parkour)',
        event_type: 'evenement_special',
        description:
          'Week-end associatif exceptionnel sur les spots historiques du Parkour français. Transport, hébergement et encadrement inclus.',
        image_url: '/assets/official/parkour-histoire.webp',
        start_date: daysFromNow(60),
        end_date: daysFromNow(62),
        location: 'Lisses & Évry (Départ Gare Montpellier Saint-Roch)',
        capacity: 20,
        price_member_cents: 14000,
        price_non_member_cents: 18000,
        family_discount_percent: 10,
        requires_authorization: 1,
      },
      {
        slug: 'assemblee-generale-amp',
        title: 'Assemblée Générale Annuelle AMP',
        event_type: 'evenement_special',
        description:
          'Bilan moral et financier de l’association, projets de la saison et verre de l’amitié ouvert à tous les adhérents et parents.',
        image_url: '/assets/official/groupe-amp.webp',
        start_date: daysFromNow(14),
        end_date: daysFromNow(14),
        location: 'Maison pour Tous Albert Camus - Montpellier',
        capacity: 80,
        price_member_cents: 0,
        price_non_member_cents: 0,
        family_discount_percent: 0,
        requires_authorization: 0,
      },
    ];

    const insertEvent = db.prepare(
      `INSERT OR IGNORE INTO events
         (slug, title, event_type, description, image_url, start_date, end_date, location, capacity,
          price_member_cents, price_non_member_cents, family_discount_percent, requires_authorization, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const updateEventImageIfNull = db.prepare(
      `UPDATE events
       SET image_url = ?
       WHERE slug = ? AND (image_url IS NULL OR TRIM(image_url) = '')`
    );
    for (const ev of events) {
      insertEvent.run(
        ev.slug,
        ev.title,
        ev.event_type,
        ev.description,
        ev.image_url,
        ev.start_date,
        ev.end_date,
        ev.location,
        ev.capacity,
        ev.price_member_cents,
        ev.price_non_member_cents,
        ev.family_discount_percent,
        ev.requires_authorization
      );
      updateEventImageIfNull.run(ev.image_url, ev.slug);
    }

    // 6. Shop products + variants
    const catalog = [
      {
        slug: 'tshirt-amp-officiel',
        name: 'T-shirt AMP Officiel Noir/Bleu Électrique',
        category: 'textile',
        description:
          'T-shirt technique respirant 100 % coton bio peigné 180g, coupe athlétique, sérigraphie AMP Bleu Électrique.',
        price_cents: 2200,
        image_url: '/assets/official/activite-cours.webp',
        variants: [
          { label: '10-14 ans - Noir/Bleu', sku: 'AMP-TS-JR', stock: 12 },
          { label: 'S - Noir/Bleu', sku: 'AMP-TS-S', stock: 15 },
          { label: 'M - Noir/Bleu', sku: 'AMP-TS-M', stock: 20 },
          { label: 'L - Noir/Bleu', sku: 'AMP-TS-L', stock: 18 },
          { label: 'XL - Noir/Bleu', sku: 'AMP-TS-XL', stock: 10 },
        ],
      },
      {
        slug: 'sweat-amp-capuche',
        name: 'Sweat AMP Capuche',
        category: 'textile',
        description:
          'Hoodie molleton épais 350g/m², intérieur brossé ultra confortable pour les sessions hivernales en extérieur.',
        price_cents: 4500,
        image_url: '/assets/official/cours-10-14-1.webp',
        variants: [
          { label: 'S - Noir Obsidienne', sku: 'AMP-SW-S', stock: 10 },
          { label: 'M - Noir Obsidienne', sku: 'AMP-SW-M', stock: 14 },
          { label: 'L - Noir Obsidienne', sku: 'AMP-SW-L', stock: 12 },
          { label: 'XL - Noir Obsidienne', sku: 'AMP-SW-XL', stock: 6 },
        ],
      },
      {
        slug: 'bracelet-silicone-amp',
        name: 'Bracelet Silicone AMP',
        category: 'accessoire',
        description:
          'Bracelet gravé en creux "Entraide • Dépassement • Partage • Respect", silicone haute résistance.',
        price_cents: 500,
        image_url: '/assets/official/cours-10-14-2.webp',
        variants: [
          { label: 'Unique - Bleu Électrique', sku: 'AMP-BR-BLU', stock: 50 },
          { label: 'Unique - Noir Obsidienne', sku: 'AMP-BR-BLK', stock: 40 },
        ],
      },
      {
        slug: 'gourde-inox-amp',
        name: 'Gourde Inox AMP',
        category: 'accessoire',
        description:
          'Gourde isotherme double paroi acier inoxydable 750 ml avec gravure laser Montpellier Parkour.',
        price_cents: 1800,
        image_url: '/assets/official/activite-demo.webp',
        variants: [
          { label: '750 ml - Noir Mat Gravé', sku: 'AMP-GD-750', stock: 25 },
        ],
      },
    ];

    const insertProduct = db.prepare(
      `INSERT OR IGNORE INTO products (slug, name, category, description, price_cents, image_url, active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    const updateProductImageIfNull = db.prepare(
      `UPDATE products
       SET image_url = ?
       WHERE slug = ? AND (image_url IS NULL OR TRIM(image_url) = '' OR image_url LIKE '/assets/shop/%')`
    );
    const getProductBySlug = db.prepare('SELECT id FROM products WHERE slug = ?');
    const insertVariant = db.prepare(
      `INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock)
       VALUES (?, ?, ?, ?)`
    );

    for (const prod of catalog) {
      insertProduct.run(
        prod.slug,
        prod.name,
        prod.category,
        prod.description,
        prod.price_cents,
        prod.image_url
      );
      updateProductImageIfNull.run(prod.image_url, prod.slug);
      const row = getProductBySlug.get(prod.slug);
      for (const v of prod.variants) {
        insertVariant.run(row.id, v.label, v.sku, v.stock);
      }
    }

    // 7. Promo codes (PASSSPORT50, COUPDEPOUCE, BIENVENUE10)
    const promos = [
      {
        code: 'PASSSPORT50',
        kind: 'pass_sport',
        discount_type: 'fixed',
        discount_value: 5000,
        max_uses: null,
      },
      {
        code: 'COUPDEPOUCE',
        kind: 'coup_de_pouce',
        discount_type: 'fixed',
        discount_value: 3000,
        max_uses: null,
      },
      {
        code: 'BIENVENUE10',
        kind: 'promo',
        discount_type: 'percent',
        discount_value: 10,
        max_uses: 100,
      },
    ];

    const insertPromo = db.prepare(
      `INSERT OR IGNORE INTO promo_codes (code, kind, discount_type, discount_value, max_uses, active)
       VALUES (?, ?, ?, ?, ?, 1)`
    );
    for (const pr of promos) {
      insertPromo.run(pr.code, pr.kind, pr.discount_type, pr.discount_value, pr.max_uses);
    }
  });

  tx();
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  initDb();
  seedDatabase();
  console.log('[AMP Seed] Base de données initialisée et peuplée avec succès.');
  closeDb();
}
