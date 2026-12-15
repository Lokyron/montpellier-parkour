import { Link } from 'react-router-dom';
import { Calendar, Clock, MapPin, Check, ArrowRight, Info, Tag, Pencil } from 'lucide-react';
import { COURSE_GROUPS, INCLUDED_KIT, OFFICIAL_ASSETS } from '../data/ampData';
import { useAuth } from '../context/AuthContext';

function CourseColumn({ indexLabel, categoryTitle, subtitle, priceLabel, groups, anchorId }) {
  return (
    <div id={anchorId} className="card card-offwhite accent-bar-top" style={{ padding: 24 }}>
      <div className="flex-between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div>
          <div className="flex-row" style={{ gap: 10 }}>
            <span className="index-num">{indexLabel}</span>
            <div>
              <div className="eyebrow eyebrow--light">{subtitle}</div>
              <h2 className="display-md mt-1">{categoryTitle}</h2>
            </div>
          </div>
        </div>
        <span className="badge badge-accent-light font-mono" style={{ fontSize: '0.84rem', padding: '6px 12px' }}>
          {priceLabel}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 20 }}>
        {groups.map((group) => (
          <article
            key={group.id}
            className="card card-light"
            style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div className="flex-between">
              <div className="flex-row" style={{ gap: 8 }}>
                <span className="badge badge-accent-light">{group.level}</span>
                <h3 className="display-md" style={{ fontSize: '1.1rem' }}>
                  {group.title}
                </h3>
              </div>
              <span className="font-mono" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                {group.priceEur} € / an
              </span>
            </div>

            <p className="text-muted-light" style={{ fontSize: '0.88rem', margin: 0 }}>
              {group.summary}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {group.sessions.map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    backgroundColor: 'var(--bg-offwhite)',
                    border: '1px solid var(--border-light)',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius)',
                  }}
                >
                  <div className="flex-between">
                    <span className="font-display" style={{ textTransform: 'uppercase', fontSize: '0.88rem' }}>
                      <Calendar size={13} style={{ display: 'inline', marginRight: 6 }} />
                      {s.day}
                    </span>
                    <span className="font-mono text-accent-light" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                      <Clock size={12} style={{ display: 'inline', marginRight: 5 }} />
                      {s.time}
                    </span>
                  </div>
                  <div className="mt-1" style={{ fontSize: '0.84rem', fontWeight: 500 }}>
                    <MapPin size={13} style={{ display: 'inline', marginRight: 5 }} />
                    {s.location}
                  </div>
                  {s.address && (
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.74rem', marginTop: 2 }}>
                      {s.address}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <Link to={`/adhesion?group=${group.id}`} className="btn btn-dark btn-sm">
              <span>S’inscrire en {group.title}</span>
              <ArrowRight size={15} />
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function Cours() {
  const { isAdmin, hasRole } = useAuth();
  const canEditPricing = isAdmin && hasRole('super_admin', 'secretaire', 'tresoriere');
  const youthGroups = COURSE_GROUPS.filter((g) => g.ageCategory === '10-14 ans');
  const adultGroups = COURSE_GROUPS.filter((g) => g.ageCategory === '+15 ans');

  return (
    <>
      <section className="page-hero" style={{ padding: '44px 0 38px' }}>
        <div className="container">
          <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div className="eyebrow">Saison Sportive - Montpellier</div>
            {canEditPricing && (
              <Link to="/admin?tab=pricing" className="admin-inline-edit-btn">
                <Pencil size={13} />
                <span>Éditer cette section</span>
              </Link>
            )}
          </div>
          <h1 className="display-xl mt-1">Cours &amp; Tarifs</h1>
          <p className="page-hero__lead" style={{ marginTop: 10 }}>
            Deux entraînements par semaine par groupe, encadrés par nos bénévoles diplômés FPK.
            Séances en extérieur (accessibles en tramway) et au Palais Universitaire des sports.
          </p>
        </div>
      </section>

      {/* Side-by-Side Comparative Layout: 10-14 ans vs +15 ans */}
      <section className="section-sm band-light">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 24, alignItems: 'start' }}>
            <CourseColumn
              anchorId="jeunes"
              indexLabel="01"
              subtitle="Catégorie Jeunes"
              categoryTitle="Cours 10 - 14 ans"
              priceLabel="180 € / saison"
              groups={youthGroups}
            />
            <CourseColumn
              anchorId="adultes"
              indexLabel="02"
              subtitle="Lycéens & Adultes"
              categoryTitle="Cours +15 ans"
              priceLabel="160 € - 180 € / saison"
              groups={adultGroups}
            />
          </div>

          {/* High-Visibility Pass'Sport & Coup de Pouce Banner right below comparison */}
          <div className="editorial-banner mt-4">
            <div className="flex-between" style={{ gap: 24, alignItems: 'center' }}>
              <div style={{ flex: '1 1 520px' }}>
                <div className="eyebrow">
                  <Tag size={13} />
                  <span>Aides Financières &amp; Réductions Immédiates</span>
                </div>
                <h2 className="display-md mt-1">
                  Pass’Sport (50 €) &amp; Coup de Pouce Jeune acceptés
                </h2>
                <p className="text-muted-dark mt-1" style={{ fontSize: '0.94rem', marginBottom: 0 }}>
                  Saisissez votre code Pass’Sport ou Coup de Pouce Jeune directement lors de votre
                  adhésion en ligne : la déduction est calculée au centime près avant le paiement.
                </p>
              </div>
              <Link to="/adhesion" className="btn btn-primary btn-lg">
                <span>Calculer mon tarif &amp; adhérer</span>
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Photo Gallery */}
      <section className="section-sm band-offwhite" style={{ borderTop: '1px solid var(--border-light)' }}>
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow eyebrow--light">Sur le terrain</div>
              <h2 className="display-md mt-1">Séances encadrées à Montpellier</h2>
            </div>
            <Link to="/association" className="btn btn-sm btn-outline-light">
              <span>Voir les spots tramway</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div
            className="grid"
            style={{
              gridTemplateColumns: '1.4fr 1fr 1fr',
              gap: 16,
            }}
          >
            {OFFICIAL_ASSETS.cours1014.map((src, idx) => (
              <div
                key={src}
                className="img-zoom-wrap"
                style={{
                  height: 220,
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--border-light)',
                }}
              >
                <img
                  src={src}
                  alt={`Cours Parkour Montpellier - photo ${idx + 1}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Included Kit & Weekly Locations */}
      <section className="section band-dark">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 28, alignItems: 'stretch' }}>
            <div className="card card-dark accent-bar-left">
              <div className="eyebrow">Tout compris</div>
              <h2 className="display-md mt-1">Inclus dans chaque cotisation</h2>
              <ul
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '20px 0 0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {INCLUDED_KIT.map((item) => (
                  <li key={item} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Check size={18} className="text-accent" style={{ flexShrink: 0 }} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card card-dark" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div className="eyebrow">Organisation hebdomadaire</div>
                <h2 className="display-md mt-1">Lieux de rendez-vous en direct</h2>
                <p className="text-muted-dark mt-2" style={{ fontSize: '0.94rem' }}>
                  Les séances en extérieur tournent sur les différents quartiers de Montpellier pour
                  varier les obstacles et les surfaces.
                </p>
                <div
                  className="alert mt-3"
                  style={{
                    backgroundColor: 'var(--bg-obsidian)',
                    borderColor: 'var(--border-dark-strong)',
                    color: 'var(--text-on-dark)',
                  }}
                >
                  <Info size={18} className="text-accent" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.88rem' }}>
                    L’arrêt de tramway exact ou le gymnase est publié chaque semaine dans votre
                    Espace Membre.
                  </span>
                </div>
              </div>
              <Link to="/espace-membre" className="btn btn-outline-dark mt-3">
                <span>Accéder à l’Espace Membre</span>
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
