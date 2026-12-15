# Montpellier Parkour V3

Plateforme unifiée (site vitrine, boutique associative, billetterie, espace adhérent PWA et cockpit d'administration) pour l'**Association Montpellier Parkour (AMP)**, créée en 2009 et affiliée à la Fédération de Parkour (FPK).

## Stack technique

- **Backend (`server/`)** : Node.js 22 (ESM), Express 4, `better-sqlite3` (base SQLite transactionnelle), `bcryptjs`, `jsonwebtoken` (cookies `HttpOnly`), `otplib` (2FA TOTP), Stripe Checkout + Webhooks, Brevo (SMTP & API Contacts).
- **Frontend (`web/`)** : React 18, React Router 6, Vite 5, `lucide-react`, `qrcode.react`, manifeste PWA.
- **Déploiement** : Image Docker multi-stage (`Dockerfile` + `docker-compose.yml`) servant l'API et le build `web/dist` sur le port `3001` avec volume persistant `/data`.

## Démarrage rapide avec Docker

```bash
cp .env.example .env
docker compose up -d --build
```

L'application est accessible sur `http://localhost:3001`.

## Développement local

### Backend (`server/`)

```bash
cd server
npm install
npm run seed
npm test
npm run dev
```

### Frontend (`web/`)

```bash
cd web
npm install
npm run dev
```

## Comptes de démonstration (preview)

- **Membre** : `membre.demo@montpellier-parkour.fr` / `MembreDemo2026!`
- **Coach / Admin** : `coach.admin@montpellier-parkour.fr` / `CoachAdmin2026!`

## Architecture

- `BRIEF.md` : cahier des charges et décisions de cadrage.
- `server/src/schema.sql` : schéma SQLite complet (utilisateurs, mineurs, adhésions, pièces justificatives, planning, présences, événements, boutique, codes promo, logs Brevo).
- `web/src/components/Layout.jsx` : navigation vitrine + panier global persistant.
- `web/src/components/AppShell.jsx` : interface applicative dédiée pour `/espace-membre` et `/admin`.
