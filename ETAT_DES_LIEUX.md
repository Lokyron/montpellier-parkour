# État des lieux & Suivi de développement — Montpellier Parkour V3

> **Dernière mise à jour :** 25 décembre 2026  
> **Objectif :** Plateforme unifiée pour l'**Association Montpellier Parkour (AMP)** (vitrine publique, adhésions en ligne, billetterie stages QR, boutique associative, carte des spots, espace membre PWA, messagerie interne et cockpit d'administration).

---

## 1. Avancement global vers la mise en production : **~84 %**

Le socle technique et métier (backend, base de données, espace membre, cockpit admin, paiement Stripe, Docker/CI) est déjà très avancé. Les **~16 % restants** portent principalement sur le branchement des clés de production (Brevo, Stripe, domaine), la complétude légale (mentions légales/RGPD), l'optimisation des médias et les finitions UX/accessibilité.

| Domaine | Avancement | État synthétique |
|---|---|---|
| **Backend & API Métier** (`server/`) | **92 %** | 15 routeurs complets, SQLite transactionnelle, RBAC, 2FA, SSE, 19 blocs de tests backend. Manque : endpoint public `forgot-password` et `contact`. |
| **Espace Membre & Admin** (`web-v4/`) | **95 %** | Portail membre (7 onglets), Cockpit Admin (10 onglets), chat temps réel avec sondages/fichiers, sync app mobile V2. |
| **Infrastructure, Docker & CI/CD** | **90 %** | `Dockerfile.v4` multi-stage, `docker-compose.yml`, CI GitHub Actions + publication GHCR. Manque : `.env` prod final, DNS/HTTPS, tests front en CI. |
| **Vitrine publique & Parcours** (`web-v4/`) | **82 %** | Toutes les pages publiques + SEO (`PageMeta.jsx`, JSON-LD, `robots.txt`, `sitemap.xml`). Manque : formulaire Contact réel, demande reset MDP, perf images. |
| **Conformité légale & Qualité** | **70 %** | Tests d'intégration backend solides, mais 0 test automatisé frontend et mentions légales/RGPD à compléter sur `/documents-et-rgpd`. |
| **Services externes (Stripe & Brevo)** | **65 %** | Intégrations codées côté serveur, mais actives en mode **démo / `dry_run`** en attente des clés et webhooks de production. |

---

## 2. Stack technique complète

### Frontend (`web-v4/` — `montpellier-parkour-web` v3.0.0)
- **Cœur :** React `18.3.1`, React Router `6.28.0`, Vite `5.4.11` (`@vitejs/plugin-react` `4.3.4`).
- **Paiement :** `@stripe/react-stripe-js` `8.0.1` + `@stripe/stripe-js` `10.5.1` (Stripe Embedded Checkout + fallback mode démo).
- **Cartographie & QR :** `leaflet` `1.9.4` (tuiles Esri, IGN Orthophotos, CARTO), `qrcode.react` `4.1.0` (billets), `jsqr` `1.4.0` (scan/check-in).
- **UI & PWA :** `lucide-react` `0.468.0`, CSS modulaire (`tokens.css`, `global.css`, `theme4.css`, `mobile.css`, `mobile-pages.css`, `skeleton.css`), `manifest.webmanifest` + Service Worker (`sw.js`).

### Backend (`server/` — `amp-server` v1.0.0)
- **Runtime & Serveur :** Node.js `>=20` (ESM, Node `22` en Docker/CI), Express `4.21.2`.
- **Base de données :** SQLite via `better-sqlite3` `13.2.0` (volume persistant `/data/amp.db` en prod).
- **Sécurité & Auth :** `jsonwebtoken` `9.0.2` (cookies `HttpOnly`), `bcryptjs` `2.4.3`, `otplib` `12.0.1` (2FA TOTP), `helmet` `8.0.0`, `cors` `2.8.5`, `express-rate-limit` `8.7.6`, `cookie-parser` `1.4.7`.
- `sharp` (conversion WebP & compression d'images), `stripe` `17.7.0`, `nodemailer` `6.10.0` (+ API Brevo), `multer` `1.4.5-lts.1` (uploads locaux sécurisés `/data/uploads`), `qrcode` `1.5.4`, `dotenv` `16.4.7`.
- **Tests :** `node --test` (`server/tests/api.test.js` et `server/tests/sync.test.js`).

### Déploiement & CI/CD
- **Conteneurisation :** `Dockerfile.v4` (build `web-v4/dist` servi par Express sur le port `3002`, user non-root `node`, healthcheck `/api/health`) + `docker-compose.yml`.
- **GitHub Actions :**
  - `.github/workflows/ci.yml` : tests backend (`npm test`) + build frontend (`npm run build`) sur `main`.
  - `.github/workflows/docker.yml` : build et push automatique de l'image Docker sur `ghcr.io/<owner>/montpellier-parkour`.

---

## 3. Ce que la plateforme fait actuellement

### Côté public (`web-v4/src/pages/`)
- **Accueil (`Landing.jsx`) :** Hero diaporama, présentation AMP (depuis 2009, FPK, 100 % bénévole), badge saison dynamique, activités et accès rapides vers l'inscription avec tarifs dynamiques.
- **Cours & Tarifs (`Cours.jsx`) :** Comparatif `10–14 ans` vs `+15 ans`, horaires, bannières Pass'Sport / Coup de Pouce Jeune et simulateur interactif de tarif connecté à `/api/public/overview`.
- **Adhésion en ligne (`Adhesion.jsx`) :** Tunnel complet (compte obligatoire, bénéficiaire soi-même ou mineur rattaché, contrôle d'âge automatique, options, validation serveur des codes promo/aides, questionnaire santé 9 questions + export `.txt`, dépôt des pièces justificatives, ajout au panier).
- **Stages & Événements (`Stages.jsx`) :** Calendrier (Mois/Semaine) et liste filtrable, inscription multi-participants, codes promo, paiement Stripe/démo et génération de billets QR Code.
- **Boutique (`Boutique.jsx`) & Panier (`Layout.jsx`) :** Catalogue filtrable avec variantes/tailles/stock en temps réel, panier persistant unifié (adhésions + boutique), codes promo, paiement Stripe Embedded / démo, retrait aux cours.
- **Carte des spots (`Cartes.jsx`) :** Carte Leaflet interactive (Spots & Voyages), filtres, proposition de nouveaux spots avec photo par les membres connectés et validation staff.
- **Association (`Association.jsx`), Parkour (`Parkour.jsx`), Documents & RGPD (`Documents.jsx`), Contact & FAQ (`Contact.jsx`) :** Contenu éditorial, organigramme dynamique par pôles, FAQ accordéon et checklist des pièces.
- **SEO (`PageMeta.jsx`, `index.html`, `robots.txt`, `sitemap.xml`) :** Titres, descriptions, canoniques, OpenGraph, Twitter Cards par route + JSON-LD `SportsOrganization` et `FAQPage`.

### Côté Membre, Encadrant & Admin
- **Authentification (`AuthPages.jsx`, `VerifyEmail.jsx`, `ResetPassword.jsx`) :** Inscription, connexion, vérification e-mail, 2FA TOTP, réinitialisation mot de passe par token.
- **Espace Membre (`MemberPortal.jsx`) :** 7 onglets (vue d'ensemble, suivi adhésion/pièces, gestion des mineurs, planning hebdomadaire avec lieux de RDV, billets QR, commandes boutique, sécurité/2FA).
- **Messagerie temps réel (`ChatDrawer.jsx`) :** Canaux manuels, par séance et par événement, réponses en fil, pièces jointes et sondages interactifs.
- **Cockpit Admin (`AdminCockpit.jsx`) :** 10 onglets (stats, membres/rôles RBAC/actions en masse, campagnes & révision dossiers, planning & appel/émargement, finances & capture Stripe/exports, boutique & commandes, synchro Brevo & logs e-mails, modération spots, CMS contenu/médias, corbeille/restauration) + appairage QR app mobile V2 (`sync.js`).

### Côté Backend (`server/src/routes/`)
- 15 routeurs couvrant : `admin.js`, `auth.js`, `chat.js`, `documents.js`, `events.js`, `memberships.js`, `minors.js`, `planning.js`, `promos.js`, `public.js`, `realtime.js`, `shop.js`, `spots.js`, `sync.js`, `webhooks.js`.

---

## 4. Historique récent (25/12/2026)

- [x] Correction des slugs d'adhésion sur `Landing.jsx` (`10-14-debutant`, `15-plus-debutant`).
- [x] Ajout du lien « Mot de passe oublié ? » sur `AuthPages.jsx` (+ correction de l'import `Link`).
- [x] Synchronisation dynamique des tarifs et de la pilule saison (`SAISON ... OUVERTE`) avec `/api/public/overview` sur `Landing.jsx` et `Cours.jsx`.
- [x] Initialisation du compteur de messages non lus à `0` dans `Layout.jsx`.
- [x] **Vérification e-mail & Templates d'e-mails transactionnels unifiés** :
  - Correction de la double invocation dans `VerifyEmail.jsx` (`verifiedTokenRef`) qui provoquait l'erreur *« Lien de vérification invalide ou déjà utilisé. »*.
  - Moteur de templates HTML unifié (`renderAmpEmailHtml` & `renderEmailNoticeBox` dans `server/src/lib/brevo.js`) aux couleurs AMP (`#141821` / `#0284C7` / `#FAF8F5`) avec mention transactionnelle de pied de page et objets sans tirets longs (`-`).
  - Suppression des e-mails superflus (`membership_hold_authorized`, `membership_capture`, notifications e-mail de chat) et intégration de l'explication dynamique de l'empreinte bancaire directement dans `membership_application`.
- [x] **Export adhérents filtré & trié pour l'administration** :
  - Route `GET /api/admin/members/export` (`server/src/routes/admin.js`) avec filtres (saison, groupe, statut, catégorie mineur/majeur, droit à l'image), tri (nom, groupe, naissance, inscription), 3 préréglages de colonnes (`Complet`, `Licence FPK`, `Encadrement / Urgences`), aperçu compteur et export CSV UTF-8 BOM sécurisé.
  - Modale dédiée « Exporter des adhérents » dans `AdminCockpit.jsx`.
- [x] **Workflow post-adhésion & Carte d'adhérent PDF** :
  - Générateur PDF nominatif (`server/src/lib/membershipCard.js` avec `pdfkit` + logos officiels AMP/FPK + photo d'inscription, sans QR code), bloqué tant que l'adhésion n'est pas `active` et payée/capturée.
  - E-mail immédiat de prise en compte (réexplication de l'empreinte bancaire 7 jours si aides), puis e-mail différé de confirmation définitive avec carte PDF en pièce jointe (`brevo.js` + `confirmation_card_sent_at`).
  - Route `GET /api/memberships/:id/card` et bouton de téléchargement dans `MemberPortal.jsx`.
  - Reprise automatique de la photo d'inscription (`doc_type = 'photo'`) comme photo de profil par défaut (`users.avatar_url`) pour le titulaire.
- [x] **Finalisation complète du tunnel d'adhésion (Front + Back)** :
  - Correction des slugs `+15 ans` (`15-debutant`/`15-avance`) et synchronisation des tarifs/groupes/frais Stripe depuis `/api/public/overview` dans `Adhesion.jsx`, avec cumul Pass'Sport + Coup de Pouce, upload justificatif `pass_sport`, taille max 10 Mo, consentement RGPD, et nettoyage du code mort.
  - Refonte du checkout panier (`Layout.jsx`) : file d'attente multi-articles (boutique + plusieurs adhésions), suppression du panier uniquement après confirmation Stripe, et notice d'empreinte temporaire.
  - Correction du workflow pièces & capture (`admin.js`, `stripe.js`, `webhooks.js`, `documents.js`, `minors.js`, `memberships.js`) : suppression de `droit_image` des pièces uploadées, `medical` conditionnel, maintien du statut `active` si empreinte `authorized`, incrémentation `current_uses` à la capture réduite, gestion `payment_intent.canceled`, purge RGPD de `health_questionnaire_json`, validation âge `< 18` sur `minors`, e-mails de confirmation/rejet ciblés.
  - Mise à jour de `MemberPortal.jsx` (compteur de pièces réel, confirmation immédiate via `/api/payments/session-status`, masquage du bouton de paiement si empreinte autorisée) et `AdminCockpit.jsx` (affichage santé/droit à l'image/T-shirt/expiration empreinte, filtre par saison, libellés FR, correction modale manuelle).
- [x] **Éditeur CMS complet de la vitrine publique** :
  - Extension du schéma `site_content` (`server/src/lib/siteContent.js`) pour couvrir toutes les pages publiques (`global`, `landing`, `cours`, `association`, `parkour`, `cartes`, `stages`, `boutique`, `adhesion`, `documents`, `contact`) + route `GET /api/admin/media`.
  - Création de `SiteContentContext.jsx` avec synchronisation temps réel SSE (`content`) et raccordement de `Layout.jsx` + toutes les pages publiques.
  - Refonte de l'onglet Admin « Contenu & Photos » via `SiteContentEditor.jsx` (édition par page, médiathèque WebP, réorganisation des listes, réinitialisation par section, aperçu en un clic).
- [x] **Optimisation & conversion WebP complète des images** :
  - Conversion de 35 visuels statiques de `web-v4/public/assets/official/` en WebP (`11,82 Mo` → `5,68 Mo`, favicon conservée en PNG) et mise à jour des références (`web-v4/` + `seed.js`).
  - Conversion automatique en WebP à l'upload côté backend (`server/src/lib/images.js` avec `sharp`) pour tous les médias affichés (site/boutique/équipe `admin.js`, spots `spots.js`, avatars `auth.js`, pièces jointes images `chat.js`).
  - Compression automatique par défaut des images de pièces justificatives d'adhésion (`documents.js`) en conservant leur format d'origine.

---

## 5. Ce qu'il reste à faire avant mise en production publique

### Bloquant / Prioritaire pour la prod
- [ ] **Connecter Brevo** : configurer `BREVO_API_KEY` / SMTP en prod et remplacer le formulaire factice de `Contact.jsx` par un vrai endpoint `POST /api/public/contact` avec anti-spam.
- [ ] **Parcours "Mot de passe oublié" autonome** : ajouter `POST /api/auth/forgot-password` côté backend + formulaire de demande d'e-mail sur `/reinitialiser-mot-de-passe` quand aucun `?token=` n'est présent (actuellement seul l'admin peut générer un lien).
- [ ] **Configurer Stripe en production** : renseigner `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` et `STRIPE_WEBHOOK_SECRET` (sortir du mode démo).
- [ ] **Sécurité & `.env` production** : définir un `JWT_SECRET` fort (>= 32 caractères, différent de `.env.example`), configurer `CORS_ORIGIN` et `APP_PUBLIC_URL` avec le vrai domaine, et mettre à jour le domaine dans `web-v4/public/sitemap.xml` (actuellement `https://montpellier-parkour.fr`).
- [ ] **Mentions légales & RGPD complets** (`web-v4/src/pages/Documents.jsx`) : ajouter éditeur, directeur de publication, hébergeur, RNA/SIRET, adresse, durées de conservation RGPD et règlement intérieur téléchargeable.

### Important — Qualité, Performance & Accessibilité
- [ ] **Optimisation du bundle & Hero** :
  - Optimiser le Hero de `Landing.jsx` (`fetchpriority="high"` sur la 1re slide, `loading="lazy"` sur les suivantes).
  - Ajouter du code-splitting (`React.lazy` / `Suspense`) dans `App.jsx` pour les pages lourdes (`AdminCockpit`, `MemberPortal`, `Cartes`, `Stages`).
  - Aligner `web-v4/public/manifest.webmanifest` sur `#FAF8F5` + icônes PNG 192×192 et 512×512.
- [ ] **Coordonnées & visibilité vitrine** : afficher e-mail officiel et réseaux sur `Contact.jsx`, et exposer plus visiblement la carte des spots dans la navigation desktop.
- [ ] **Accessibilité (a11y)** : corriger `role="tablist"` dans `Layout.jsx`, ajouter `:focus-visible` global + lien d'évitement (« Aller au contenu principal »), remplacer `<article role="button">` par `<button>` dans `Boutique.jsx`.
- [ ] **Tests automatisés Frontend** : ajouter des tests E2E/composants (`Vitest` / `Playwright`) dans la CI pour éviter les régressions UI.
