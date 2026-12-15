# BRIEF — Montpellier Parkour V3

> Plateforme unifiée (Vitrine + Boutique + Espace Membre/Planning PWA + Cockpit Admin) pour l'Association Montpellier Parkour (AMP, loi 1901, affiliée FPK).

## 1. Décisions de cadrage validées
1. **Comptes & Familles** : Chaque utilisateur a son compte ; un parent peut créer et gérer plusieurs profils de mineurs rattachés.
2. **Dépôt de pièces justificatives** : Upload direct sur la plateforme (règlement intérieur signé, droit à l'image, attestation RC, certificat médical / questionnaire de santé, photo d'identité) avec workflow `pending` / `approved` / `rejected` + motif de refus.
3. **Pass'Sport & Coup de Pouce Jeune** : Saisie du code et justificatif sur la plateforme ; calcul 100 % côté serveur (Stripe ne reçoit que le montant final net).
4. **Paiement en 3x** : Reporté à une phase ultérieure (hors périmètre V1).
5. **Boutique** : Textile (t-shirts, sweats) + accessoires (bracelets, gourdes) avec variantes (tailles/couleurs) et gestion de stock. Retrait aux cours uniquement pour l'instant.
6. **Stages & Billetterie** : Événements paramétrables (stages vacances dès 7 ans, journées spéciales, voyages AMP, AG) avec génération de billets QR Code scannables.
7. **Tarifs & Réductions** : Paramétrables par événement (tarif adhérent vs non-adhérent, remises).
8. **Remplacement complet de TeamPulse** : Planning hebdomadaire, annonce du lieu de RDV (arrêt de tram / gymnase), appel/émargement par les encadrants. Plateforme installable en **PWA** (application native prévue plus tard).
9. **Rôles RBAC** :
   - `super_admin` : accès total (Théo).
   - `secretaire` : gestion membres, dossiers, événements, communications (quasi-total hors config critique/suppression système).
   - `tresoriere` : finances, paiements Stripe, exports comptables, codes promo.
   - `encadrant` : modification du planning des cours, publication lieu RDV, émargement/appel des séances.
   - `membre` : espace personnel, mineurs rattachés, dossiers, billets QR, commandes boutique, planning.
10. **Frais Stripe** : Option configurable (répercutés sur le tarif ou absorbés par l'association).
11. **Brevo** : E-mails transactionnels (SMTP/API) + synchronisation des contacts et listes pour campagnes marketing.
12. **Hébergement** : VPS avec conteneur Docker (preview locale immédiate via Docker Desktop).
13. **RGPD & Sécurité** : Purge automatique/planifiable des pièces sensibles (certificats médicaux, photos) en fin de saison ; 2FA TOTP pour les comptes Admin.
14. **Direction artistique (Anti-AI-Slop)** :
    - Palette stricte : **Noir obsidienne (`#090A0F`)**, **Blanc pur (`#FFFFFF`)**, **Bleu électrique clair (`#00C8FF` / `#38D6FF`)**, surfaces neutres (`#11131C`, `#F4F7FA`).
    - Zéro gradient violet, zéro émoji dans l'UI (icônes vectorielles `lucide-react` uniquement).
    - Typographie : `Space Grotesk` (titres), `Inter` (corps), `JetBrains Mono` (horaires, tarifs, codes, métriques).
    - Continuité visuelle totale entre la vitrine publique, la boutique, l'espace membre et le cockpit admin.

## 2. Contenu réel scrappé (à intégrer)
- **Association** : Montpellier Parkour (AMP), créée en 2009, 100 % bénévole, affiliée FPK. Valeurs : Entraide, Dépassement, Partage, Respect.
- **Équipe** : Théo (Président / Encadrant), Floriane (Trésorière), Manon (Secrétaire), Mehdi (Responsable encadrants / Coach), Maix, Evane, Louis, Simon (Encadrants).
- **Cours 10–14 ans** (180 €/an, inclut adhésion, assurance, licence, t-shirt) :
  - Débutant : Mercredi 17h00–18h30 (Extérieur, tram) & Samedi 09h30–11h00 (Extérieur, tram).
  - Avancé : Jeudi 20h00–21h00 (Palais Universitaire des sports, 1243 Av. du Pic Saint-Loup) & Samedi 11h00–12h30 (Extérieur, tram).
- **Cours +15 ans** (Débutant 160 €/an, Avancé 180 €/an ; inclut adhésion, assurance, licence, t-shirt) :
  - Débutant : Mardi 18h30–20h00 (Extérieur) & Dimanche 15h00–17h00 Hiver / 18h00–20h00 Été (Extérieur).
  - Avancé : Jeudi 20h00–22h00 (Palais Universitaire des sports) & Dimanche 15h00–17h00 Hiver / 18h00–20h00 Été (Extérieur).

## 3. Architecture & Contrat API
- `server/` : Node.js 20 ESM, Express 4, `better-sqlite3`, `bcryptjs`, `jsonwebtoken` (cookie HttpOnly), `otplib` (2FA), `stripe`, `nodemailer`, `multer` (upload local sécurisé). Port `3001`.
- `web/` : React 18, React Router 6, Vite 5, `lucide-react`, `qrcode.react` (ou génération SVG QR).
- En production/Docker : Express sert l'API sous `/api/*` et les fichiers statiques buildés de `web/dist` sur le même port (`3001` ou `8080`), avec volume persistant `/data` pour `amp.db` et `/data/uploads`.

### Endpoints principaux
- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `POST /api/auth/2fa/setup`, `POST /api/auth/2fa/verify`
- `GET /api/public/overview` (cours, prochains événements, produits phares, équipe)
- `GET /api/minors`, `POST /api/minors`, `PUT /api/minors/:id`
- `GET /api/memberships`, `POST /api/memberships/apply`, `POST /api/documents/upload`, `GET /api/documents/:id/file`
- `GET /api/planning/sessions`, `POST /api/planning/sessions`, `PUT /api/planning/sessions/:id`, `POST /api/planning/sessions/:id/attendance`
- `GET /api/events`, `POST /api/events/:id/register`, `GET /api/tickets/mine`
- `GET /api/shop/products`, `POST /api/shop/checkout`
- `POST /api/promos/validate` (Pass'Sport / Coup de Pouce / code promo)
- `POST /api/webhooks/stripe`
- `GET /api/admin/stats`, `GET /api/admin/members`, `PUT /api/admin/members/:id/role`
- `GET /api/admin/dossiers`, `PUT /api/admin/dossiers/:id/review`
- `POST /api/admin/events`, `POST /api/admin/products`, `POST /api/admin/promos`, `POST /api/admin/brevo/sync`, `POST /api/admin/rgpd/purge`
