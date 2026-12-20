import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, ShieldCheck, Upload, Lock, ArrowRight, ChevronDown } from 'lucide-react';

const REQUIRED_DOCS = [
  {
    code: 'REGLEMENT',
    title: 'Règlement intérieur signé',
    audience: 'Tous les adhérents',
    description:
      'Engagement de respect des règles de sécurité, des encadrants et de l’espace public montpelliérain.',
  },
  {
    code: 'IMAGE',
    title: 'Autorisation de droit à l’image',
    audience: 'Tous les adhérents (signée par le responsable légal pour les mineurs)',
    description:
      'Accord ou refus explicite pour l’utilisation de photos/vidéos associatives sur les supports AMP.',
  },
  {
    code: 'RC',
    title: 'Attestation de Responsabilité Civile',
    audience: 'Tous les adhérents',
    description:
      'Attestation d’assurance responsabilité civile couvrant le pratiquant (fournie par votre assureur habitation).',
  },
  {
    code: 'SANTE',
    title: 'Certificat médical ou Questionnaire de santé',
    audience: 'Selon âge et renouvellement FPK',
    description:
      'Certificat de non-contre-indication à la pratique du Parkour ou attestation QS-Sport.',
  },
  {
    code: 'PHOTO',
    title: 'Photo d’identité',
    audience: 'Tous les adhérents',
    description:
      'Permet aux encadrants d’identifier rapidement les pratiquants lors de l’appel et des stages.',
  },
];

export default function Documents() {
  const [openDoc, setOpenDoc] = useState(null);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Dossier d’Adhésion &amp; Règlement</div>
          <h1 className="display-xl mt-2">Documents &amp; RGPD</h1>
          <p className="page-hero__lead">
            Toutes les pièces justificatives se déposent directement sur la plateforme depuis votre
            Espace Membre, avec suivi de validation en temps réel.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow eyebrow--light">Pièces obligatoires</div>
              <h2 className="display-lg mt-1">Checklist du dossier complet</h2>
            </div>
            <Link to="/espace-membre" className="btn btn-primary">
              <Upload size={16} />
              <span>Déposer mes documents</span>
            </Link>
          </div>

          <div className="grid grid-2">
            {REQUIRED_DOCS.map((doc) => {
              const isOpen = openDoc === doc.code;
              return (
                <article key={doc.code} className={`card card-offwhite mp-doc-card${isOpen ? ' is-open' : ''}`}>
                  <button
                    type="button"
                    className="mp-doc-card__trigger"
                    onClick={() => setOpenDoc(isOpen ? null : doc.code)}
                    aria-expanded={isOpen}
                  >
                    <div className="flex-between">
                      <span className="badge badge-accent-light font-mono">{doc.code}</span>
                      <FileText size={18} className="text-accent-light mp-desktop-only-768" />
                      <ChevronDown size={18} className="mp-doc-card__chevron mp-only-768" />
                    </div>
                    <h3 className="display-md mt-2 mp-doc-card__title" style={{ fontSize: '1.15rem' }}>
                      {doc.title}
                    </h3>
                  </button>
                  <div className="mp-doc-card__body">
                    <div className="font-mono text-muted-light mt-1" style={{ fontSize: '0.78rem' }}>
                      {doc.audience}
                    </div>
                    <p className="text-muted-light mt-2" style={{ fontSize: '0.92rem', marginBottom: 0 }}>
                      {doc.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section band-warm">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 28 }}>
            <div className="card card-light">
              <ShieldCheck size={22} className="text-accent-light" />
              <h2 className="display-md mt-2">Workflow de validation</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.94rem' }}>
                Chaque document déposé passe par le statut <code className="font-mono">pending</code>,
                puis est vérifié par le secrétariat (<code className="font-mono">approved</code> ou{' '}
                <code className="font-mono">rejected</code> avec motif précis pour correction rapide).
              </p>
            </div>
            <div className="card card-light">
              <Lock size={22} className="text-accent-light" />
              <h2 className="display-md mt-2">Protection des données (RGPD)</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.94rem' }}>
                Les pièces sensibles (certificats médicaux, photos) sont stockées de manière
                sécurisée et purgées automatiquement en fin de saison sportive.
              </p>
              <Link to="/adhesion" className="btn btn-outline-light btn-sm mt-3">
                <span>Démarrer une adhésion</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
