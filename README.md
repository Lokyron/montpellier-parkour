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

### Frontend (`web-v4/`)

```bash
cd web-v4
npm install
npm run dev
```

## Architecture

- `ETAT_DES_LIEUX.md` : état des lieux complet, stack technique, avancement et roadmap de mise en production.
- `server/src/schema.sql` : schéma SQLite complet (utilisateurs, mineurs, adhésions, pièces justificatives, planning, présences, événements, boutique, codes promo, logs Brevo).
- `web-v4/src/components/Layout.jsx` : navigation vitrine + panier global persistant.
- `web-v4/src/components/AppShell.jsx` : interface applicative dédiée pour `/espace-membre` et `/admin`.
