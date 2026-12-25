import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, ShieldCheck, Upload, Lock, ChevronDown } from 'lucide-react';
import { useSiteContent } from '../context/SiteContentContext';

export default function Documents() {
  const { content } = useSiteContent();
  const d = content.documents || {};
  const requiredDocs = Array.isArray(d.required_docs) ? d.required_docs : [];
  const [openDoc, setOpenDoc] = useState(null);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">{d.hero_eyebrow || 'Dossier administratif & Confidentialité'}</div>
          <h1 className="display-xl mt-2">{d.hero_title || 'Documents & RGPD'}</h1>
          <p className="page-hero__lead">{d.hero_lead}</p>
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
            {requiredDocs.map((doc) => {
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
              <h2 className="display-md mt-2">{d.workflow_title || 'Workflow de validation'}</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.94rem' }}>
                {d.workflow_text}
              </p>
            </div>
            <div className="card card-light">
              <Lock size={22} className="text-accent-light" />
              <h2 className="display-md mt-2">{d.rgpd_title || 'Protection des données (RGPD)'}</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.94rem' }}>
                {d.rgpd_text}
              </p>
              <Link to="/adhesion" className="btn btn-outline-light btn-sm mt-3">
                <span>Démarrer une adhésion</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
