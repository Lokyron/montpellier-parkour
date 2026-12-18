import { Link } from 'react-router-dom';
import { Lock, User, Shield, ArrowRight } from 'lucide-react';

export function ConnexionPlaceholder() {
  return (
    <section className="section band-offwhite" style={{ minHeight: '65vh', display: 'flex', alignItems: 'center' }}>
      <div className="container" style={{ maxWidth: 520 }}>
        <div className="card card-light">
          <div className="eyebrow">Authentification AMP</div>
          <h1 className="display-md mt-2">
            <Lock size={20} className="text-accent-light" style={{ display: 'inline', marginRight: 8 }} />
            Connexion &amp; Inscription
          </h1>
          <p className="text-muted-light mt-2">
            L’interface complète de connexion, inscription et 2FA TOTP est raccordée à l’API{' '}
            <code className="font-mono">/api/auth/*</code>.
          </p>
          <div className="flex-row mt-3">
            <Link to="/adhesion" className="btn btn-primary">
              <span>Démarrer une adhésion</span>
              <ArrowRight size={16} />
            </Link>
            <Link to="/" className="btn btn-outline-light">
              <span>Retour vitrine</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function EspaceMembrePlaceholder() {
  return (
    <section className="section band-light" style={{ minHeight: '65vh' }}>
      <div className="container">
        <div className="card card-offwhite">
          <div className="eyebrow eyebrow--light">PWA Membre</div>
          <h1 className="display-md mt-2">
            <User size={20} className="text-accent-light" style={{ display: 'inline', marginRight: 8 }} />
            Espace Membre &amp; Planning
          </h1>
          <p className="text-muted-light mt-2">
            Planning hebdomadaire, lieu de RDV en direct, profils mineurs, dépôt de justificatifs et
            billets QR Code.
          </p>
          <Link to="/cours-et-tarifs" className="btn btn-dark mt-2">
            <span>Voir les créneaux des cours</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export function AdminPlaceholder() {
  return (
    <section className="section band-offwhite" style={{ minHeight: '65vh' }}>
      <div className="container">
        <div className="card card-light">
          <div className="eyebrow">RBAC - Bureau &amp; Encadrants</div>
          <h1 className="display-md mt-2">
            <Shield size={20} className="text-accent-light" style={{ display: 'inline', marginRight: 8 }} />
            Cockpit Admin AMP
          </h1>
          <p className="text-muted-light mt-2">
            Validation des dossiers, gestion planning/émargement, événements QR, boutique, codes
            promo et synchronisation Brevo.
          </p>
          <Link to="/" className="btn btn-outline-light mt-2">
            <span>Retour à l’accueil</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
