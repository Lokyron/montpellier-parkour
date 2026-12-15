import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Ticket,
  Users,
  Zap,
  CheckCircle2,
  Pencil,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  AMP_VALUES,
  ACTIVITIES_SHOWCASE,
  OFFICIAL_ASSETS,
  FALLBACK_EVENTS,
  FALLBACK_PRODUCTS,
} from '../data/ampData';

const DEFAULT_HERO_CAROUSEL = [
  '/assets/official/hero-parkour.jpg',
  '/assets/official/groupe-amp.jpg',
  '/assets/official/activite-cours.jpg',
];

function parseHeroCarousel(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  if (!Array.isArray(list)) return DEFAULT_HERO_CAROUSEL;
  const urls = list
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        return (item.url || item.src || item.image_url || item.image || '').trim();
      }
      return '';
    })
    .filter(Boolean);
  return urls.length > 0 ? urls : DEFAULT_HERO_CAROUSEL;
}

const VALUE_ICONS = {
  entraide: Users,
  depassement: Zap,
  partage: ShieldCheck,
  respect: CheckCircle2,
};

export default function Landing() {
  const { isAdmin, hasRole } = useAuth();
  const canEditContent = isAdmin && hasRole('super_admin', 'secretaire', 'tresoriere');
  const [overview, setOverview] = useState(null);
  const [siteContent, setSiteContent] = useState({});
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/api/public/overview'),
      api.get('/api/public/site-content'),
    ]).then(([overviewRes, contentRes]) => {
      if (!active) return;
      if (overviewRes.status === 'fulfilled' && overviewRes.value) {
        setOverview(overviewRes.value);
      }
      if (contentRes.status === 'fulfilled' && contentRes.value) {
        const raw = contentRes.value;
        const normalized = raw.content && typeof raw.content === 'object' ? raw.content : raw;
        setSiteContent(normalized || {});
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const heroSlides = useMemo(
    () => parseHeroCarousel(siteContent?.hero_slides || siteContent?.hero_carousel),
    [siteContent?.hero_slides, siteContent?.hero_carousel]
  );

  useEffect(() => {
    if (activeSlide >= heroSlides.length) {
      setActiveSlide(0);
    }
  }, [heroSlides.length, activeSlide]);

  useEffect(() => {
    if (heroSlides.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % heroSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, activeSlide]);

  const goPrevSlide = () => {
    setActiveSlide((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
  };

  const goNextSlide = () => {
    setActiveSlide((prev) => (prev + 1) % heroSlides.length);
  };

  const activityImages = {
    cours: siteContent.cours_img || OFFICIAL_ASSETS.activities.cours,
    initiation: siteContent.initiation_img || OFFICIAL_ASSETS.activities.initiation,
    demo: siteContent.demo_img || OFFICIAL_ASSETS.activities.demo,
  };

  const activities = ACTIVITIES_SHOWCASE.map((act) => ({
    ...act,
    image: activityImages[act.id] || act.image,
  }));

  const groupImage = siteContent.groupe_img || OFFICIAL_ASSETS.group;

  const nextEvents =
    overview?.events?.length > 0 ? overview.events.slice(0, 3) : FALLBACK_EVENTS.slice(0, 3);
  const featuredProducts =
    overview?.products?.length > 0 ? overview.products.slice(0, 3) : FALLBACK_PRODUCTS.slice(0, 3);

  return (
    <>
      {/* Hero Section with Dynamic Photo Carousel */}
      <section className="hero">
        <div className="hero-carousel" aria-hidden="true">
          {heroSlides.map((src, idx) => (
            <div
              key={`${src}-${idx}`}
              className={`hero-slide${idx === activeSlide ? ' is-active' : ''}`}
              style={{ backgroundImage: `url(${src})` }}
            />
          ))}
        </div>
        <div className="hero-overlay" aria-hidden="true" />

        <div className="container hero-content">
          <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderRadius: '999px',
                background: 'rgba(255, 255, 255, 0.1)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#E2E8F0',
              }}
            >
              <img
                src="/assets/official/logo-fpk.png"
                alt="FPK"
                style={{ width: 18, height: 18, objectFit: 'contain' }}
              />
              <span>Affiliée à la Fédération de Parkour (FPK)</span>
            </div>
            {canEditContent && (
              <Link to="/admin?tab=content" className="admin-inline-edit-btn">
                <Pencil size={13} />
                <span>Éditer cette section</span>
              </Link>
            )}
          </div>
          <h1 className="display-xl mt-2" style={{ maxWidth: 920 }}>
            {siteContent.hero_title &&
            siteContent.hero_title !== 'Association Montpellier Parkour' &&
            !siteContent.hero_title.includes('Art du Déplacement') ? (
              siteContent.hero_title
            ) : (
              <>
                Association
                <br />
                <span className="text-accent">Montpellier Parkour</span>
              </>
            )}
          </h1>
          <p
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(1.1rem, 2vw, 1.38rem)',
              fontWeight: 600,
              color: '#FFFFFF',
              marginTop: 10,
              marginBottom: 8,
            }}
          >
            {siteContent.hero_slogan || 'Construis ta confiance, maîtrise ton mouvement.'}
          </p>
          <p className="page-hero__lead" style={{ marginTop: 0 }}>
            {siteContent.hero_subtitle ||
              'Depuis 2009, Montpellier Parkour forme pratiquants débutants et confirmés à travers une pédagogie 100 % bénévole, sécurisée et fidèle à l’esprit du Parkour. Cours hebdomadaires en extérieur et au Palais Universitaire des sports.'}
          </p>

          <div className="flex-row hero-cta-row mt-4">
            <Link to="/adhesion" className="btn btn-lg btn-primary">
              <span>Démarrer mon adhésion</span>
              <ArrowRight size={18} />
            </Link>
            <Link to="/cours" className="btn btn-lg btn-outline-dark">
              <span>Horaires &amp; Tarifs</span>
            </Link>
            <Link to="/stages" className="btn btn-lg btn-outline-dark">
              <span>Stages vacances</span>
            </Link>
          </div>

          {heroSlides.length > 1 && (
            <div className="hero-carousel-controls">
              <div className="hero-indicators" role="tablist" aria-label="Diapositives du bandeau">
                {heroSlides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeSlide}
                    aria-label={`Afficher la photo ${idx + 1}`}
                    className={`hero-indicator${idx === activeSlide ? ' is-active' : ''}`}
                    onClick={() => setActiveSlide(idx)}
                  />
                ))}
              </div>
              <div className="hero-nav-group">
                <button
                  type="button"
                  className="hero-nav-btn"
                  onClick={goPrevSlide}
                  aria-label="Photo précédente"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  className="hero-nav-btn"
                  onClick={goNextSlide}
                  aria-label="Photo suivante"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}

          <div
            className="grid grid-4 mt-4"
            style={{
              paddingTop: 32,
              borderTop: '1px solid var(--border-dark)',
              marginTop: 48,
            }}
          >
            <div>
              <div className="font-mono text-accent" style={{ fontSize: '1.75rem', fontWeight: 700 }}>
                2009
              </div>
              <div className="text-muted-dark" style={{ fontSize: '0.88rem' }}>
                Création de l’association à Montpellier
              </div>
            </div>
            <div>
              <div className="font-mono text-accent" style={{ fontSize: '1.75rem', fontWeight: 700 }}>
                100 %
              </div>
              <div className="text-muted-dark" style={{ fontSize: '0.88rem' }}>
                Équipe dirigeante et encadrants bénévoles
              </div>
            </div>
            <div>
              <div className="font-mono text-accent" style={{ fontSize: '1.75rem', fontWeight: 700 }}>
                FPK
              </div>
              <div className="text-muted-dark" style={{ fontSize: '0.88rem' }}>
                Affiliée Fédération de Parkour
              </div>
            </div>
            <div>
              <div className="font-mono text-accent" style={{ fontSize: '1.75rem', fontWeight: 700 }}>
                160 €
              </div>
              <div className="text-muted-dark" style={{ fontSize: '0.88rem' }}>
                Saison complète licence + assurance + t-shirt
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Orientation */}
      <section className="section band-offwhite">
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow eyebrow--light">Orientation rapide</div>
              <h2 className="display-lg mt-1">Trouvez votre créneau</h2>
            </div>
            <Link to="/cours" className="btn btn-outline-light">
              <span>Tout le planning</span>
              <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grid grid-3">
            <article className="card card-light card-interactive accent-bar-top">
              <div className="flex-between">
                <span className="index-num">01</span>
                <span className="badge badge-accent-light">10 - 14 ans</span>
              </div>
              <div className="flex-between mt-2">
                <h3 className="display-md">Jeunes &amp; Collégiens</h3>
                <span className="font-mono" style={{ fontWeight: 700 }}>
                  180 € / an
                </span>
              </div>
              <p className="text-muted-light mt-1" style={{ fontSize: '0.94rem' }}>
                Groupes Débutant (Mercredi &amp; Samedi) et Avancé (Jeudi au Palais Universitaire
                &amp; Samedi). Encadrement adapté et progression sécurisée.
              </p>
              <Link to="/cours#jeunes" className="btn btn-dark btn-sm mt-3">
                <span>Voir les horaires</span>
                <ArrowRight size={14} />
              </Link>
            </article>

            <article className="card card-light card-interactive accent-bar-top">
              <div className="flex-between">
                <span className="index-num">02</span>
                <span className="badge badge-accent-light">+15 ans &amp; Adultes</span>
              </div>
              <div className="flex-between mt-2">
                <h3 className="display-md">Lycéens &amp; Adultes</h3>
                <span className="font-mono" style={{ fontWeight: 700 }}>
                  160 € - 180 €
                </span>
              </div>
              <p className="text-muted-light mt-1" style={{ fontSize: '0.94rem' }}>
                Débutant (Mardi &amp; Dimanche) à 160 €/an, Avancé (Jeudi gymnase 2h &amp; Dimanche)
                à 180 €/an. Conditionnement, technique et lignes urbaines.
              </p>
              <Link to="/cours#adultes" className="btn btn-dark btn-sm mt-3">
                <span>Voir les horaires</span>
                <ArrowRight size={14} />
              </Link>
            </article>

            <article className="card card-light card-interactive accent-bar-top">
              <div className="flex-between">
                <span className="index-num">03</span>
                <span className="badge badge-warm">Dès 7 ans</span>
              </div>
              <div className="flex-between mt-2">
                <h3 className="display-md">Stages &amp; Événements</h3>
                <span className="font-mono text-accent-light" style={{ fontWeight: 700 }}>
                  Billetterie QR
                </span>
              </div>
              <p className="text-muted-light mt-1" style={{ fontSize: '0.94rem' }}>
                Stages vacances dès 7 ans, journées spéciales, jams et voyages AMP. Tarifs
                préférentiels adhérents et billets QR Code instantanés.
              </p>
              <Link to="/stages" className="btn btn-primary btn-sm mt-3">
                <span>Voir les stages</span>
                <ArrowRight size={14} />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* Official Activities Showcase */}
      <section className="section band-warm">
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow">Sur le Terrain</div>
              <h2 className="display-lg mt-1">Cours, Initiations &amp; Démonstrations</h2>
            </div>
            <div className="flex-row" style={{ gap: 10 }}>
              {canEditContent && (
                <Link to="/admin?tab=content" className="admin-inline-edit-btn">
                  <Pencil size={13} />
                  <span>Éditer cette section</span>
                </Link>
              )}
              <Link to="/association" className="btn btn-outline-light">
                <span>Découvrir l’équipe</span>
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>

          <div className="grid grid-3">
            {activities.map((act) => (
              <article
                key={act.id}
                className="card card-light"
                style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
              >
                <div className="img-zoom-wrap" style={{ height: 210 }}>
                  <img
                    src={act.image}
                    alt={act.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  <span
                    className="badge badge-accent-dark"
                    style={{
                      position: 'absolute',
                      top: 12,
                      left: 12,
                      backgroundColor: 'rgba(15, 23, 42, 0.82)',
                    }}
                  >
                    {act.subtitle}
                  </span>
                </div>
                <div style={{ padding: 20, flex: 1 }}>
                  <h3 className="display-md" style={{ fontSize: '1.2rem' }}>
                    {act.title}
                  </h3>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem', marginBottom: 0 }}>
                    {act.description}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div
            className="card card-light mt-4"
            style={{
              padding: 0,
              overflow: 'hidden',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              alignItems: 'center',
            }}
          >
            <div style={{ height: 250, overflow: 'hidden' }}>
              <img
                src={groupImage}
                alt="Groupe Association Montpellier Parkour"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div style={{ padding: 28 }}>
              <div className="eyebrow">Communauté AMP</div>
              <h3 className="display-md mt-1">Un collectif bénévole depuis 2009</h3>
              <p className="text-muted-light mt-1" style={{ fontSize: '0.93rem' }}>
                Jeunes, adultes, encadrants et bénévoles réunis autour d’une pratique sans
                compétition, centrée sur le partage et la progression sécurisée sur les spots de
                Montpellier.
              </p>
              <Link to="/association" className="btn btn-primary btn-sm mt-2">
                <span>Rencontrer l’association</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Values Section */}
      <section className="section band-light">
        <div className="container">
          <div className="eyebrow eyebrow--light">ADN Montpellier Parkour</div>
          <h2 className="display-lg mt-1">Quatre piliers depuis 2009</h2>

          <div className="grid grid-4 mt-3">
            {AMP_VALUES.map((val, idx) => {
              const Icon = VALUE_ICONS[val.id] || ShieldCheck;
              return (
                <div key={val.id} className="card card-offwhite accent-bar-left">
                  <div className="flex-between">
                    <Icon size={22} className="text-accent-light" />
                    <span className="index-num" style={{ fontSize: '1.65rem' }}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <h3 className="display-md mt-2" style={{ fontSize: '1.2rem' }}>
                    {val.title}
                  </h3>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem' }}>
                    {val.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* TeamPulse Replacement Highlight */}
      <section className="section band-offwhite">
        <div className="container">
          <div className="grid grid-2" style={{ alignItems: 'center', gap: 40 }}>
            <div>
              <div className="eyebrow">Plateforme Unifiée &amp; PWA</div>
              <h2 className="display-lg mt-1">
                Tout votre club.{' '}
                <span className="text-accent-light">Zéro dispersion.</span>
              </h2>
              <p className="text-muted-light mt-2">
                L’AMP remplace les outils externes par une plateforme installable sur mobile :
                planning hebdomadaire, annonce du lieu de rendez-vous exact (arrêt de tram ou
                gymnase), appel par les encadrants, dépôt des pièces et billetterie QR Code.
              </p>
              <div className="flex-row mt-3">
                <Link to="/espace-membre" className="btn btn-primary">
                  <Smartphone size={16} />
                  <span>Ouvrir l’Espace Membre</span>
                </Link>
                <Link to="/adhesion" className="btn btn-outline-light">
                  <span>Créer mon dossier</span>
                </Link>
              </div>
            </div>

            <div className="grid grid-2" style={{ gap: 16 }}>
              <div className="card card-light">
                <MapPin size={20} className="text-accent-light" />
                <div className="font-display mt-2" style={{ fontSize: '1rem', textTransform: 'uppercase' }}>
                  Lieu de RDV en direct
                </div>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem' }}>
                  Arrêt de tram ou gymnase publié directement par votre encadrant avant chaque séance.
                </p>
              </div>
              <div className="card card-light">
                <Users size={20} className="text-accent-light" />
                <div className="font-display mt-2" style={{ fontSize: '1rem', textTransform: 'uppercase' }}>
                  Comptes Famille
                </div>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem' }}>
                  Un compte parent permet de rattacher et suivre plusieurs profils de mineurs.
                </p>
              </div>
              <div className="card card-light">
                <Ticket size={20} className="text-accent-light" />
                <div className="font-display mt-2" style={{ fontSize: '1rem', textTransform: 'uppercase' }}>
                  Billets QR Code
                </div>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem' }}>
                  Stages, jams et déplacements accessibles avec QR code scannable sur place.
                </p>
              </div>
              <div className="card card-light">
                <ShieldCheck size={20} className="text-accent-light" />
                <div className="font-display mt-2" style={{ fontSize: '1rem', textTransform: 'uppercase' }}>
                  Pass’Sport intégré
                </div>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem' }}>
                  Déduction immédiate de vos codes Pass’Sport et Coup de Pouce Jeune au centime près.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Next Events & Featured Shop */}
      <section className="section band-light">
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow eyebrow--light">À venir</div>
              <h2 className="display-lg mt-1">Prochains stages &amp; événements</h2>
            </div>
            <Link to="/stages" className="btn btn-outline-light">
              <span>Tous les événements</span>
              <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grid grid-3">
            {nextEvents.map((ev) => (
              <article key={ev.id} className="card card-offwhite card-interactive">
                <div className="flex-between">
                  <span className="badge badge-accent-light">{ev.category || 'Stage'}</span>
                  <span className="font-mono" style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                    {ev.memberPriceEur === 0 ? 'Gratuit adhérent' : `Dès ${ev.memberPriceEur} €`}
                  </span>
                </div>
                <h3 className="display-md mt-2" style={{ fontSize: '1.18rem' }}>
                  {ev.title}
                </h3>
                <div className="flex-row mt-2 text-muted-light" style={{ fontSize: '0.85rem' }}>
                  <Calendar size={14} />
                  <span className="font-mono">{ev.date}</span>
                </div>
                <div className="flex-row mt-1 text-muted-light" style={{ fontSize: '0.85rem' }}>
                  <MapPin size={14} />
                  <span>{ev.location}</span>
                </div>
                <Link to="/stages" className="btn btn-dark btn-sm mt-3">
                  <span>Réserver</span>
                  <ArrowRight size={14} />
                </Link>
              </article>
            ))}
          </div>

          <div className="section-divider" />

          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow eyebrow--light">Équipement officiel</div>
              <h2 className="display-lg mt-1">Boutique de l’association</h2>
            </div>
            <Link to="/boutique" className="btn btn-outline-light">
              <ShoppingBag size={16} />
              <span>Accéder à la boutique</span>
            </Link>
          </div>

          <div className="grid grid-3">
            {featuredProducts.map((prod) => (
              <article key={prod.id} className="card card-light card-interactive">
                <div className="flex-between">
                  <span className="badge badge-neutral-light">{prod.category}</span>
                  <span className="font-mono" style={{ fontWeight: 700 }}>
                    {prod.priceEur} €
                  </span>
                </div>
                <h3 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  {prod.name}
                </h3>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem' }}>
                  {prod.description}
                </p>
                <Link to="/boutique" className="btn btn-outline-light btn-sm mt-3">
                  <span>Choisir une taille</span>
                  <ArrowRight size={14} />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
