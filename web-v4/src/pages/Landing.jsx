import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, UserPlus, MapPin, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import { OFFICIAL_ASSETS } from '../data/ampData';
import { api } from '../lib/api';
import { useSiteContent } from '../context/SiteContentContext';

export default function Landing() {
  const { content } = useSiteContent();
  const landing = content.landing || {};
  const heroSlides =
    Array.isArray(landing.slides) && landing.slides.length > 0
      ? landing.slides
      : (content.hero_slides || []).map((src) => ({ src, objectPosition: '50% 45%', shiftX: '0px' }));
  const activities = Array.isArray(landing.activities) ? landing.activities : [];
  const kpis = Array.isArray(landing.kpis) ? landing.kpis : [];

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
    if (heroSlides.length <= 1) return undefined;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [heroSlides.length]);

  const safeSlideIdx = heroSlides.length > 0 ? slideIdx % heroSlides.length : 0;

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
          {heroSlides.map((slide, idx) => (
            <div
              key={`${slide.src}-${idx}`}
              className={`t4-hero__slide${idx === safeSlideIdx ? ' is-active' : ''}`}
            >
              <img
                src={slide.src}
                alt=""
                className="t4-hero__slide-blur"
                style={{ objectPosition: slide.objectPosition || '50% 45%' }}
              />
              <img
                src={slide.src}
                alt=""
                className="t4-hero__slide-main"
                style={{
                  objectPosition: slide.objectPosition || '50% 45%',
                  '--shift-x': slide.shiftX || '0px',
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
              <span className="t4-hero__sub">{landing.hero_eyebrow || 'Association'}</span>
              {(content.hero_title || 'Association Montpellier Parkour')
                .replace(/^Association\s+/i, '')
                .replace(/\s+Parkour$/i, '')}{' '}
              {/parkour$/i.test(content.hero_title || 'Parkour') && <em>PARKOUR</em>}
            </h1>
            <p className="t4-hero__lead">{landing.hero_lead || content.hero_subtitle}</p>
            <div className="t4-hero__ctas">
              <Link to="/cours-et-tarifs" className="btn btn-primary">
                {landing.cta_primary_label || 'Découvrir les cours & tarifs'}
              </Link>
              <Link to="/adhesion?group=10-14-debutant" className="btn t4-hero__cta-signup">
                <UserPlus size={16} aria-hidden="true" />
                <span>{landing.cta_secondary_label || 'Démarrer mon inscription'}</span>
              </Link>
            </div>

            <div className="t4-hero__kpis t4-hero__kpis--desktop">
              {kpis.map((kpi, idx) => {
                const match = String(kpi.value || '').match(/^(.*?)([./%])$/);
                return (
                  <div key={idx} className="t4-kpi-box">
                    <div className="t4-kpi-box__val">
                      {match ? (
                        <>
                          {match[1]}
                          <span>{match[2]}</span>
                        </>
                      ) : (
                        kpi.value
                      )}
                    </div>
                    <div className="t4-kpi-box__label">{kpi.label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="t4-hero__controls" aria-label="Contrôles du diaporama">
          <button
            type="button"
            className="t4-hero__arrow"
            onClick={() =>
              setSlideIdx((prev) => (prev - 1 + heroSlides.length) % Math.max(1, heroSlides.length))
            }
            aria-label="Photo précédente"
          >
            <ChevronLeft size={15} />
          </button>
          <div className="t4-hero__dots">
            {heroSlides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`t4-hero__dot${idx === safeSlideIdx ? ' is-active' : ''}`}
                onClick={() => setSlideIdx(idx)}
                aria-label={`Photo ${idx + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="t4-hero__arrow"
            onClick={() => setSlideIdx((prev) => (prev + 1) % Math.max(1, heroSlides.length))}
            aria-label="Photo suivante"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </section>

      <div className="t4-mobile-kpi-strip" aria-label="Chiffres clés">
        {kpis.map((kpi, idx) => (
          <div key={idx} className="t4-mobile-kpi-item">
            <div className="t4-mobile-kpi-item__val">{kpi.value}</div>
            <div className="t4-mobile-kpi-item__lbl">{kpi.label}</div>
          </div>
        ))}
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
              <div className="eyebrow eyebrow--light">{landing.activities_eyebrow || 'Nos activités'}</div>
              <h2>{landing.activities_title || 'Une pratique adaptée à chaque envie'}</h2>
            </div>
            <p>{landing.activities_subtitle}</p>
          </div>

          <div
            className="t4-grid-3 t4-mobile-carousel"
            ref={actCarouselRef}
            onScroll={() => handleCarouselScroll(actCarouselRef, setActDot, activities.length || 3)}
          >
            {activities.map((act, idx) => {
              const badgeCls =
                act.badge_variant === 'warning'
                  ? 'badge-warning'
                  : act.badge_variant === 'success'
                    ? 'badge-success'
                    : 'badge-accent-light';
              return (
                <article key={idx} className="t4-card">
                  <img
                    src={act.image}
                    alt={act.title}
                    className="t4-activity-card__img"
                  />
                  <div className="t4-activity-card__body">
                    <span className={`badge ${badgeCls}`} style={{ alignSelf: 'flex-start' }}>
                      {act.badge}
                    </span>
                    <h3>{act.title}</h3>
                    <p>{act.description}</p>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="t4-mobile-swipe-dots" aria-hidden="true">
            {activities.map((_, i) => (
              <span key={i} className={`t4-mobile-swipe-dot${actDot === i ? ' is-active' : ''}`} />
            ))}
          </div>
        </div>
      </section>

      <section className="t4-section">
        <div className="container">
          <div className="t4-section-header">
            <div>
              <div className="eyebrow eyebrow--light">{landing.goals_eyebrow || 'Accès rapide'}</div>
              <h2>{landing.goals_title || 'Choisissez votre parcours'}</h2>
            </div>
            <p>{landing.goals_subtitle}</p>
          </div>

          <div
            className="t4-grid-3 t4-mobile-carousel"
            ref={goalCarouselRef}
            onScroll={() => handleCarouselScroll(goalCarouselRef, setGoalDot, 3)}
          >
            <article className="t4-card t4-goal-card">
              <div>
                <span className="badge badge-accent-light">{landing.goals_youth_badge || 'Jeunes • 2 groupes'}</span>
                <h3>{landing.goals_youth_title || '10–14 ans'}</h3>
                <p>{landing.goals_youth_desc}</p>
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
                <span className="badge badge-warning">{landing.goals_adult_badge || 'Lycéens & Adultes'}</span>
                <h3>{landing.goals_adult_title || '+15 ans'}</h3>
                <p>{landing.goals_adult_desc}</p>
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
                <span className="badge badge-success">{landing.goals_stage_badge || 'Vacances scolaires'}</span>
                <h3>{landing.goals_stage_title || 'Stages & Découverte'}</h3>
                <p>{landing.goals_stage_desc}</p>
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
