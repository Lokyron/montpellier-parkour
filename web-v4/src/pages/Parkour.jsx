import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ArrowRight, Shield, Compass, Trophy, Globe } from 'lucide-react';
import { OFFICIAL_ASSETS } from '../data/ampData';

const HISTORY_GALLERY = [
  {
    src: '/assets/official/parkour-david-belle.webp',
    alt: 'David Belle, créateur du parkour',
    caption: 'David Belle - Créateur du parkour',
    fit: 'contain',
    position: 'center top',
  },
  {
    src: '/assets/official/parkour-yamakasi.avif',
    alt: 'Film Yamakasi (2001)',
    caption: 'Yamakasi (2001)',
    fit: 'contain',
    position: 'center center',
  },
  {
    src: '/assets/official/parkour-banlieue13.jpg',
    alt: 'Banlieue 13 : Ultimatum (2009)',
    caption: 'Banlieue 13 : Ultimatum (2009)',
    fit: 'contain',
    position: 'center center',
  },
];

const TODAY_HIGHLIGHTS = [
  {
    icon: Trophy,
    badge: 'Événement local & mondial',
    title: 'Le FISE Montpellier',
    text: 'Rendez-vous incontournable de notre ville, il réunit chaque année les meilleurs traceurs et propulse le parkour sur la scène internationale.',
  },
  {
    icon: Globe,
    badge: 'Horizon olympique',
    title: 'Les Jeux Olympiques (LA 2028)',
    text: 'Le parkour y sera intégré comme 5e épreuve du pentathlon moderne (format encore à définir), ouvrant la porte à une future reconnaissance olympique.',
  },
];

export default function Parkour() {
  const [fedTab, setFedTab] = useState('fpk');

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Culture &amp; Philosophie</div>
          <h1 className="display-xl mt-2">C’est quoi le Parkour ?</h1>
          <p className="page-hero__lead">
            À l’origine, il s’agissait simplement d’aller d’un point A à un point B, le plus vite et
            le plus efficacement possible, en transformant chaque obstacle en opportunité — sans
            esprit de compétition.
          </p>
        </div>
      </section>

      {/* Section 1 : Origines & Histoire */}
      <section className="section band-light">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 40, alignItems: 'center' }}>
            <div>
              <div className="eyebrow eyebrow--light">Aux origines · Années 1990</div>
              <h2 className="display-lg mt-1">De l’entraînement utilitaire au phénomène mondial</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.96rem', lineHeight: 1.7 }}>
                Né en région parisienne (Lisses et Évry) sous l’impulsion de{' '}
                <strong>David Belle</strong>, le parkour puise ses racines dans la{' '}
                <em>Méthode Naturelle</em> de Georges Hébert et les parcours d’obstacles des
                sapeurs-pompiers de Paris, transmis par son père Raymond Belle. L’objectif initial
                est simple et utilitaire : savoir se déplacer partout, vite et en sécurité, pour
                porter secours ou se sortir de n’importe quelle situation.
              </p>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.96rem', lineHeight: 1.7 }}>
                Avec le collectif des <strong>Yamakasi</strong> puis l’explosion du cinéma et
                d’Internet dans les années 2000 - notamment grâce aux films <em>Yamakasi</em> (2001)
                et <em>Banlieue 13</em> (2004) / <em>Banlieue 13 : Ultimatum</em> (2009) - la discipline dépasse
                vite les frontières de l’Île-de-France. Porté par les premières vidéos virales, le
                parkour devient un mouvement mondial pratiqué sur tous les continents.
              </p>
            </div>

            <div className="grid grid-3 t4-mobile-carousel" style={{ gap: 12 }}>
              {HISTORY_GALLERY.map((item) => (
                <figure
                  key={item.caption}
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
                      alt={item.alt}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: item.fit,
                        objectPosition: item.position,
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
          <div className="eyebrow eyebrow--light">La discipline aujourd’hui</div>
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
                src="/assets/official/parkour-aujourdhui.jpg"
                alt="Le Parkour aujourd’hui au FISE Montpellier"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <h2 className="display-lg" style={{ marginTop: 0 }}>
                  Rayonnement mondial &amp; scène montpelliéraine
                </h2>
                <p className="text-muted-light mt-2" style={{ fontSize: '0.95rem', lineHeight: 1.65 }}>
                  Aujourd’hui, le parkour se pratique partout dans le monde, en extérieur sur le
                  mobilier urbain comme en salle sur modules dédiés, tout en gagnant en visibilité
                  grâce à des événements majeurs.
                </p>
              </div>

              <div className="grid grid-2 mt-3" style={{ gap: 12 }}>
                {TODAY_HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="card card-light accent-bar-left"
                      style={{ padding: '14px 16px' }}
                    >
                      <div className="flex-row" style={{ gap: 8 }}>
                        <Icon size={15} className="text-accent-light" />
                        <span className="font-mono text-accent-light" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                          {item.badge}
                        </span>
                      </div>
                      <h3 className="display-md mt-1" style={{ fontSize: '1.02rem' }}>
                        {item.title}
                      </h3>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem', margin: 0, lineHeight: 1.5 }}>
                        {item.text}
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
            <div className="eyebrow eyebrow--light">Deux visions de la discipline</div>
            <h2 className="display-lg mt-1">Fédération de Parkour (FPK) vs FIG</h2>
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
                  <span>Fédération de Parkour (FPK)</span>
                </span>
                <img
                  src={OFFICIAL_ASSETS.logos?.fpk || '/assets/official/logo-fpk.png'}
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
                L’approche associative et non compétitive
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
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Pratique non compétitive centrée sur la progression personnelle et le partage.</span>
                </li>
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Valorisation de l’entraînement en milieu urbain réel, dans le respect de l’espace public.</span>
                </li>
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Formation d’encadrants issus du terrain et transmission bénévole.</span>
                </li>
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Ouvert à tous les âges et tous les profils, sans logique de classement.</span>
                </li>
              </ul>
            </div>

            <div className={`card card-light t4-tab-panel--desktop-always${fedTab === 'fig' ? ' is-active' : ''}`} style={{ padding: 26 }}>
              <div className="flex-between" style={{ gap: 12, alignItems: 'center' }}>
                <span className="badge badge-neutral-light">
                  <Compass size={13} />
                  <span>Fédération Internationale de Gymnastique (FIG)</span>
                </span>
                <img
                  src="/assets/official/logo-fig.png"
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
                L’approche sportive et compétitive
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
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2, opacity: 0.6 }} />
                  <span>Discipline intégrée aux formats compétitifs (Speed-Run chronométré et Freestyle noté).</span>
                </li>
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2, opacity: 0.6 }} />
                  <span>Pratique encadrée sur des modules standardisés en arène ou en salle.</span>
                </li>
                <li style={{ display: 'flex', gap: 8 }}>
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2, opacity: 0.6 }} />
                  <span>Logique de performance, de podiums et de circuits internationaux.</span>
                </li>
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
                  src={OFFICIAL_ASSETS.logos?.fpk || '/assets/official/logo-fpk.png'}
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
                  src="/assets/official/drive/visuel-face.png"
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
                  Le choix de l’AMP : affiliée à la FPK
                </h2>
                <p className="text-muted-light mt-1" style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.6 }}>
                  Depuis 2009, l’Association Montpellier Parkour a choisi d’être affiliée à la{' '}
                  <strong>Fédération de Parkour (FPK)</strong>. Ce choix garantit à nos adhérents
                  une pratique fidèle aux valeurs du parkour - entraide, sécurité, liberté de
                  mouvement et encadrement 100 % bénévole - loin de toute pression compétitive.
                </p>
              </div>
            </div>

            <div className="flex-row t4-fpk-banner__actions" style={{ gap: 10, flexWrap: 'wrap' }}>
              <Link to="/cours-et-tarifs" className="btn btn-primary btn-sm">
                <span>Découvrir nos cours</span>
                <ArrowRight size={14} />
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
