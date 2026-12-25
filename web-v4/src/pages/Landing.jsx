import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, UserPlus, MapPin, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import { OFFICIAL_ASSETS } from '../data/ampData';
import { api } from '../lib/api';

const HERO_SLIDES = [
  {
    src: '/assets/official/banniere/DSC6872-scaled.webp',
    objectPosition: '54% 78%',
    shiftX: '0px',
  },
  {
    src: '/assets/official/banniere/cropped-DSC0889-1-scaled-1.webp',
    objectPosition: '47% 45%',
    shiftX: '11%',
  },
  {
    src: '/assets/official/banniere/cropped-DSC0903-scaled-1.webp',
    objectPosition: '48% 40%',
    shiftX: '11%',
  },
  {
    src: '/assets/official/banniere/cropped-DSC7490-scaled-1.webp',
    objectPosition: '49% 38%',
    shiftX: '0px',
  },
];

export default function Landing() {
  const [slideIdx, setSlideIdx] = useState(0);
  const [actDot, setActDot] = useState(0);
  const [goalDot, setGoalDot] = useState(0);
  const [overview, setOverview] = useState(null);
  const actCarouselRef = useRef(null);
  const goalCarouselRef = useRef(null);

  useEffect(() => {
    let active = true;
    api
      .get('/api/public/overview')
      .then((res) => {
        if (active) setOverview(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeCampaign = overview?.active_campaign;
  const campaignOpen = activeCampaign ? Boolean(activeCampaign.is_open_now) : true;
  const campaignSeason = activeCampaign?.season || overview?.settings?.current_season || '2026–2027';

  const formatPriceRange = (groups, fallback) => {
    if (!Array.isArray(groups) || groups.length === 0) return fallback;
    const prices = groups
      .map((g) => Math.round(Number(g.annual_price_cents || 0) / 100))
      .filter((p) => p > 0);
    if (prices.length === 0) return fallback;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} € / an` : `${min}–${max} € / an`;
  };

  const dbGroups = overview?.course_groups || [];
  const youthPriceLabel = formatPriceRange(
    dbGroups.filter((g) => g.age_category === '10-14'),
    '180 € / an'
  );
  const adultPriceLabel = formatPriceRange(
    dbGroups.filter((g) => g.age_category === '15+'),
    '160–180 € / an'
  );
  const stagePrices = (overview?.upcoming_events || [])
    .filter((e) => (e.type === 'stage' || e.category === 'stage') && Number(e.price_cents) > 0)
    .map((e) => Math.round(Number(e.price_cents) / 100));
  const stageMinPrice = stagePrices.length > 0 ? Math.min(...stagePrices) : 25;

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  const handleCarouselScroll = (ref, setDot, count) => {
    const el = ref.current;
    if (!el) return;
    const card = el.firstElementChild;
    if (!card) return;
    const step = card.offsetWidth + 14;
    const idx = Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / step)));
    setDot(idx);
  };

  return (
    <>
      <section className="t4-hero">
        <div className="t4-hero__bg" aria-hidden="true">
          {HERO_SLIDES.map((slide, idx) => (
            <div
              key={slide.src}
              className={`t4-hero__slide${idx === slideIdx ? ' is-active' : ''}`}
            >
              <img
                src={slide.src}
                alt=""
                className="t4-hero__slide-blur"
                style={{ objectPosition: slide.objectPosition }}
              />
              <img
                src={slide.src}
                alt=""
                className="t4-hero__slide-main"
                style={{
                  objectPosition: slide.objectPosition,
                  '--shift-x': slide.shiftX,
                }}
              />
            </div>
          ))}
        </div>
        <div className="t4-hero__scrim" aria-hidden="true" />

        <div className="container">
          {campaignOpen && (
            <div className="t4-hero__mobile-top">
              <div className="t4-hero__season-pill">
                <span className="t4-dot-live" aria-hidden="true" />
                <span>SAISON {campaignSeason} OUVERTE</span>
              </div>
            </div>
          )}

          <div className="t4-hero__content">
            <h1>
              <span className="t4-hero__sub">Association</span>
              Montpellier <em>PARKOUR</em>
            </h1>
            <p className="t4-hero__lead">
              Depuis 2009, l&apos;Association Montpellier Parkour (100 % bénévole, affiliée FPK)
              transmet la discipline en extérieur dans les rues de Montpellier, dans un esprit
              d&apos;entraide et de progression durable.
            </p>
            <div className="t4-hero__ctas">
              <Link to="/cours-et-tarifs" className="btn btn-primary">
                Découvrir les cours &amp; tarifs
              </Link>
              <Link to="/adhesion?group=10-14-debutant" className="btn t4-hero__cta-signup">
                <UserPlus size={16} aria-hidden="true" />
                <span>Démarrer mon inscription</span>
              </Link>
            </div>

            <div className="t4-hero__kpis t4-hero__kpis--desktop">
              <div className="t4-kpi-box">
                <div className="t4-kpi-box__val">
                  2009<span>.</span>
                </div>
                <div className="t4-kpi-box__label">Création de l&apos;asso</div>
              </div>
              <div className="t4-kpi-box">
                <div className="t4-kpi-box__val">
                  FPK<span>/</span>
                </div>
                <div className="t4-kpi-box__label">Fédération de Parkour</div>
              </div>
              <div className="t4-kpi-box">
                <div className="t4-kpi-box__val">
                  100<span>%</span>
                </div>
                <div className="t4-kpi-box__label">Équipe Bénévole</div>
              </div>
            </div>
          </div>
        </div>

        <div className="t4-hero__controls" aria-label="Contrôles du diaporama">
          <button
            type="button"
            className="t4-hero__arrow"
            onClick={() => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
            aria-label="Photo précédente"
          >
            <ChevronLeft size={15} />
          </button>
          <div className="t4-hero__dots">
            {HERO_SLIDES.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`t4-hero__dot${idx === slideIdx ? ' is-active' : ''}`}
                onClick={() => setSlideIdx(idx)}
                aria-label={`Photo ${idx + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="t4-hero__arrow"
            onClick={() => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
            aria-label="Photo suivante"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </section>

      <div className="t4-mobile-kpi-strip" aria-label="Chiffres clés">
        <div className="t4-mobile-kpi-item">
          <div className="t4-mobile-kpi-item__val">2009.</div>
          <div className="t4-mobile-kpi-item__lbl">Création de l&apos;asso</div>
        </div>
        <div className="t4-mobile-kpi-item">
          <div className="t4-mobile-kpi-item__val">FPK/</div>
          <div className="t4-mobile-kpi-item__lbl">Fédération de Parkour</div>
        </div>
        <div className="t4-mobile-kpi-item">
          <div className="t4-mobile-kpi-item__val">100%</div>
          <div className="t4-mobile-kpi-item__lbl">Équipe Bénévole</div>
        </div>
      </div>

      <section className="t4-mobile-quickgrid-wrap" aria-label="Accès rapides mobile">
        <div className="container">
          <div className="t4-mobile-quickgrid">
            <Link to="/cours-et-tarifs" className="t4-mobile-quickgrid__item">
              <span className="t4-mobile-quickgrid__icon">
                <Calendar size={16} aria-hidden="true" />
              </span>
              <span>Cours &amp; Tarifs</span>
            </Link>
            <Link to="/adhesion" className="t4-mobile-quickgrid__item">
              <span className="t4-mobile-quickgrid__icon">
                <UserPlus size={16} aria-hidden="true" />
              </span>
              <span>Adhésion</span>
            </Link>
            <Link to="/carte-des-spots-et-voyages" className="t4-mobile-quickgrid__item">
              <span className="t4-mobile-quickgrid__icon">
                <MapPin size={16} aria-hidden="true" />
              </span>
              <span>Spots &amp; Voyages</span>
            </Link>
            <Link to="/stages-et-evenements" className="t4-mobile-quickgrid__item">
              <span className="t4-mobile-quickgrid__icon">
                <Sparkles size={16} aria-hidden="true" />
              </span>
              <span>Stages &amp; Événements</span>
            </Link>
          </div>
        </div>
      </section>

      <section className="t4-section t4-section--warm">
        <div className="container">
          <div className="t4-section-header">
            <div>
              <div className="eyebrow eyebrow--light">Nos activités</div>
              <h2>Une pratique adaptée à chaque envie</h2>
            </div>
            <p>
              En plein air sur l&apos;architecture montpelliéraine, chaque séance privilégie la
              sécurité et le plaisir.
            </p>
          </div>

          <div
            className="t4-grid-3 t4-mobile-carousel"
            ref={actCarouselRef}
            onScroll={() => handleCarouselScroll(actCarouselRef, setActDot, 3)}
          >
            <article className="t4-card">
              <img
                src="/assets/official/activite-cours.webp"
                alt="Cours hebdomadaires de Parkour"
                className="t4-activity-card__img"
              />
              <div className="t4-activity-card__body">
                <span className="badge badge-accent-light" style={{ alignSelf: 'flex-start' }}>
                  Hebdomadaire
                </span>
                <h3>Cours réguliers à l&apos;année</h3>
                <p>
                  4 groupes de niveaux (10–14 ans et +15 ans) encadrés deux fois par semaine sur
                  les spots de Montpellier.
                </p>
              </div>
            </article>

            <article className="t4-card">
              <img
                src="/assets/official/activite-demo.webp"
                alt="Démonstrations et événements Parkour"
                className="t4-activity-card__img"
              />
              <div className="t4-activity-card__body">
                <span className="badge badge-warning" style={{ alignSelf: 'flex-start' }}>
                  Événements
                </span>
                <h3>Démonstrations &amp; Jams</h3>
                <p>
                  Rencontres associatives, sorties inter-clubs et événements locaux pour partager la
                  culture du déplacement.
                </p>
              </div>
            </article>

            <article className="t4-card">
              <img
                src="/assets/official/activite-initiation.webp"
                alt="Initiations et stages vacances"
                className="t4-activity-card__img"
              />
              <div className="t4-activity-card__body">
                <span className="badge badge-success" style={{ alignSelf: 'flex-start' }}>
                  Dès 7 ans
                </span>
                <h3>Stages &amp; Initiations</h3>
                <p>
                  Stages pendant les vacances scolaires et interventions collectivités pour
                  découvrir franchissements et réceptions.
                </p>
              </div>
            </article>
          </div>
          <div className="t4-mobile-swipe-dots" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`t4-mobile-swipe-dot${actDot === i ? ' is-active' : ''}`} />
            ))}
          </div>
        </div>
      </section>

      <section className="t4-section">
        <div className="container">
          <div className="t4-section-header">
            <div>
              <div className="eyebrow eyebrow--light">Accès rapide</div>
              <h2>Choisissez votre parcours</h2>
            </div>
            <p>
              Cliquez directement sur « S&apos;inscrire » pour ouvrir le dossier avec la formule
              pré-sélectionnée (création de compte requise).
            </p>
          </div>

          <div
            className="t4-grid-3 t4-mobile-carousel"
            ref={goalCarouselRef}
            onScroll={() => handleCarouselScroll(goalCarouselRef, setGoalDot, 3)}
          >
            <article className="t4-card t4-goal-card">
              <div>
                <span className="badge badge-accent-light">Jeunes • 2 groupes</span>
                <h3>10–14 ans</h3>
                <p>
                  Groupes Débutant (mercredi &amp; samedi) et Avancé (jeudi gymnase &amp; samedi).
                  Motricité, équilibre et autonomie.
                </p>
              </div>
              <div className="t4-goal-card__footer">
                <span className="font-mono t4-goal-card__price" style={{ fontWeight: 700 }}>
                  {youthPriceLabel}
                </span>
                <Link to="/adhesion?group=10-14-debutant" className="btn btn-primary btn-sm">
                  <span>S&apos;inscrire</span>
                </Link>
              </div>
            </article>

            <article className="t4-card t4-goal-card">
              <div>
                <span className="badge badge-warning">Lycéens &amp; Adultes</span>
                <h3>+15 ans</h3>
                <p>
                  Groupes Débutant (mardi &amp; dimanche) et Avancé (jeudi 2h au Palais
                  Universitaire &amp; dimanche).
                </p>
              </div>
              <div className="t4-goal-card__footer">
                <span className="font-mono t4-goal-card__price" style={{ fontWeight: 700 }}>
                  {adultPriceLabel}
                </span>
                <Link to="/adhesion?group=15-plus-debutant" className="btn btn-primary btn-sm">
                  <span>S&apos;inscrire</span>
                </Link>
              </div>
            </article>

            <article className="t4-card t4-goal-card">
              <div>
                <span className="badge badge-success">Vacances scolaires</span>
                <h3>Stages &amp; Découverte</h3>
                <p>
                  Stages Découverte dès 7 ans et Perfectionnement pendant les vacances, avec
                  billetterie QR Code dédiée.
                </p>
              </div>
              <div className="t4-goal-card__footer">
                <span className="font-mono t4-goal-card__price" style={{ fontWeight: 700 }}>
                  Dès {stageMinPrice} € / stage
                </span>
                <Link to="/stages-et-evenements" className="btn btn-primary btn-sm">
                  <span>Voir les stages</span>
                </Link>
              </div>
            </article>
          </div>
          <div className="t4-mobile-swipe-dots" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`t4-mobile-swipe-dot${goalDot === i ? ' is-active' : ''}`} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
