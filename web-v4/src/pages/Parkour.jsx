import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Shield, Compass, Trophy, Globe } from 'lucide-react';
import { OFFICIAL_ASSETS } from '../data/ampData';
import { useSiteContent } from '../context/SiteContentContext';

export default function Parkour() {
  const { content } = useSiteContent();
  const p = content.parkour || {};
  const historyGallery = Array.isArray(p.history_gallery) ? p.history_gallery : [];
  const todayHighlights = Array.isArray(p.today_highlights) ? p.today_highlights : [];
  const fpkPoints = Array.isArray(p.fpk_points) ? p.fpk_points : [];
  const figPoints = Array.isArray(p.fig_points) ? p.fig_points : [];
  const [fedTab, setFedTab] = useState('fpk');

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">{p.hero_eyebrow || 'Culture & Discipline'}</div>
          <h1 className="display-xl mt-2">{p.hero_title || 'C’est quoi le Parkour ?'}</h1>
          <p className="page-hero__lead">{p.hero_lead}</p>
        </div>
      </section>

      {/* Section 1 : Origines & Histoire */}
      <section className="section band-light">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 40, alignItems: 'center' }}>
            <div>
              <div className="eyebrow eyebrow--light">{p.history_eyebrow || '01 • Origines & Histoire'}</div>
              <h2 className="display-lg mt-1">{p.history_title || 'De Lisses aux rues du monde entier'}</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.96rem', lineHeight: 1.7 }}>
                {p.history_p1}
              </p>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.96rem', lineHeight: 1.7 }}>
                {p.history_p2}
              </p>
            </div>

            <div className="grid grid-3 t4-mobile-carousel" style={{ gap: 12 }}>
              {historyGallery.map((item, idx) => (
                <figure
                  key={`${item.caption}-${idx}`}
                  className="card card-offwhite"
                  style={{
                    margin: 0,
                    padding: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    className="img-zoom-wrap"
                    style={{
                      aspectRatio: '3 / 4',
                      backgroundColor: '#111622',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <img
                      src={item.src}
                      alt={item.alt || item.caption}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: item.fit || 'contain',
                        objectPosition: item.position || 'center center',
                        display: 'block',
                      }}
                    />
                  </div>
                  <figcaption
                    className="font-mono text-muted-light"
                    style={{
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      padding: '8px 10px',
                      borderTop: '1px solid var(--border-light)',
                      textAlign: 'center',
                    }}
                  >
                    {item.caption}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2 : Le Parkour aujourd'hui */}
      <section className="section band-offwhite" style={{ borderTop: '1px solid var(--border-light)' }}>
        <div className="container">
          <div className="eyebrow eyebrow--light">{p.today_eyebrow || '02 • Le Parkour aujourd’hui'}</div>
          <div className="grid grid-2 mt-1" style={{ gap: 28, alignItems: 'stretch' }}>
            <div
              className="img-zoom-wrap"
              style={{
                borderRadius: 16,
                border: '1px solid var(--border-light)',
                minHeight: 260,
                height: '100%',
              }}
            >
              <img
                src={p.today_image || '/assets/official/parkour-aujourdhui.webp'}
                alt="Le Parkour aujourd’hui au FISE Montpellier"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <h2 className="display-lg" style={{ marginTop: 0 }}>
                  {p.today_title || 'Une reconnaissance internationale croissante'}
                </h2>
                <p className="text-muted-light mt-2" style={{ fontSize: '0.95rem', lineHeight: 1.65 }}>
                  {p.today_intro}
                </p>
              </div>

              <div className="grid grid-2 mt-3" style={{ gap: 12 }}>
                {todayHighlights.map((item, idx) => {
                  const Icon = idx === 0 ? Trophy : Globe;
                  return (
                    <div
                      key={`${item.title}-${idx}`}
                      className="card card-light accent-bar-left"
                      style={{ padding: '14px 16px' }}
                    >
                      <div className="flex-row" style={{ gap: 8 }}>
                        <Icon size={15} className="text-accent-light" />
                        <span className="font-mono text-accent-light" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                          {idx === 0 ? 'Événement local & mondial' : 'Horizon olympique'}
                        </span>
                      </div>
                      <h3 className="display-md mt-1" style={{ fontSize: '1.02rem' }}>
                        {item.title}
                      </h3>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem', margin: 0, lineHeight: 1.5 }}>
                        {item.description || item.text}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3 : Deux philosophies (FPK vs FIG) */}
      <section className="section band-warm">
        <div className="container">
          <div style={{ maxWidth: 680 }}>
            <div className="eyebrow eyebrow--light">{p.fed_eyebrow || '03 • Gouvernance & Valeurs'}</div>
            <h2 className="display-lg mt-1">{p.fed_title || 'FPK vs FIG : deux visions du Parkour'}</h2>
          </div>

          <div className="t4-mobile-tabs mt-3" role="tablist" aria-label="Comparer FPK et FIG">
            <button
              type="button"
              role="tab"
              aria-selected={fedTab === 'fpk'}
              className={`t4-mobile-tabs__btn${fedTab === 'fpk' ? ' is-active' : ''}`}
              onClick={() => setFedTab('fpk')}
            >
              FPK
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={fedTab === 'fig'}
              className={`t4-mobile-tabs__btn${fedTab === 'fig' ? ' is-active' : ''}`}
              onClick={() => setFedTab('fig')}
            >
              FIG
            </button>
          </div>

          <div className="grid grid-2 mt-3" style={{ gap: 24 }}>
            <div
              className={`card card-light t4-tab-panel--desktop-always${fedTab === 'fpk' ? ' is-active' : ''}`}
              style={{ padding: 26, borderColor: 'var(--accent)', borderWidth: 2 }}
            >
              <div className="flex-between" style={{ gap: 12, alignItems: 'center' }}>
                <span className="badge badge-accent-light">
                  <Shield size={13} />
                  <span>{p.fpk_title || 'Fédération de Parkour (FPK)'}</span>
                </span>
                <img
                  src={p.fpk_logo || OFFICIAL_ASSETS.logos?.fpk || '/assets/official/logo-fpk.webp'}
                  alt="Logo Fédération de Parkour (FPK)"
                  style={{
                    height: 38,
                    width: 'auto',
                    objectFit: 'contain',
                    backgroundColor: '#FFFFFF',
                    padding: '4px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--border-light)',
                  }}
                />
              </div>
              <h3 className="display-md mt-2" style={{ fontSize: '1.18rem' }}>
                {p.fpk_subtitle || 'Fédération dédiée & indépendante'}
              </h3>
              <ul
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '14px 0 0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  fontSize: '0.92rem',
                }}
              >
                {fpkPoints.map((pt, idx) => (
                  <li key={idx} style={{ display: 'flex', gap: 8 }}>
                    <CheckCircle2 size={16} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={`card card-light t4-tab-panel--desktop-always${fedTab === 'fig' ? ' is-active' : ''}`} style={{ padding: 26 }}>
              <div className="flex-between" style={{ gap: 12, alignItems: 'center' }}>
                <span className="badge badge-neutral-light">
                  <Compass size={13} />
                  <span>{p.fig_title || 'Fédération Internationale de Gymnastique (FIG)'}</span>
                </span>
                <img
                  src={p.fig_logo || '/assets/official/logo-fig.webp'}
                  alt="Logo Fédération Internationale de Gymnastique (FIG)"
                  style={{
                    height: 38,
                    width: 'auto',
                    objectFit: 'contain',
                    backgroundColor: '#FFFFFF',
                    padding: '4px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--border-light)',
                  }}
                />
              </div>
              <h3 className="display-md mt-2" style={{ fontSize: '1.18rem' }}>
                {p.fig_subtitle || 'Approche gymnique & compétitive'}
              </h3>
              <ul
                className="text-muted-light"
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '14px 0 0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  fontSize: '0.92rem',
                }}
              >
                {figPoints.map((pt, idx) => (
                  <li key={idx} style={{ display: 'flex', gap: 8 }}>
                    <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2, opacity: 0.6 }} />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4 : Bandeau final - Choix d'affiliation de l'AMP */}
      <section className="section band-light">
        <div className="container">
          <div
            className="card card-offwhite flex-between t4-fpk-banner"
            style={{ borderLeft: '4px solid var(--accent)' }}
          >
            <div className="t4-fpk-banner__head">
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: '#FFFFFF',
                  padding: '10px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--border-light)',
                  flexShrink: 0,
                }}
              >
                <img
                  src={p.fpk_logo || OFFICIAL_ASSETS.logos?.fpk || '/assets/official/logo-fpk.webp'}
                  alt="Logo Fédération de Parkour (FPK)"
                  style={{
                    height: 36,
                    width: 'auto',
                    objectFit: 'contain',
                  }}
                />
                <span
                  aria-hidden="true"
                  style={{
                    fontWeight: 800,
                    fontSize: '0.9rem',
                    lineHeight: 1,
                    color: 'var(--accent)',
                  }}
                >
                  ×
                </span>
                <img
                  src={p.affiliation_visual || '/assets/official/drive/visuel-face.webp'}
                  alt="Logo Association Montpellier Parkour (AMP)"
                  style={{
                    height: 44,
                    width: 'auto',
                    objectFit: 'contain',
                  }}
                />
              </div>
              <div>
                <h2 className="display-md" style={{ margin: 0 }}>
                  {p.affiliation_title || 'Le choix de l’AMP : affiliée à la FPK'}
                </h2>
                <p className="text-muted-light mt-1" style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.6 }}>
                  {p.affiliation_text}
                </p>
              </div>
            </div>

            <div className="flex-row t4-fpk-banner__actions" style={{ gap: 10, flexWrap: 'wrap' }}>
              <Link to="/cours-et-tarifs" className="btn btn-primary btn-sm">
                <span>Découvrir nos cours</span>
              </Link>
              <Link to="/adhesion" className="btn btn-outline-light btn-sm">
                <span>Adhérer à l’AMP</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
