import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, MapPin, Check, Info, Tag, Pencil, Calculator } from 'lucide-react';
import { COURSE_GROUPS, INCLUDED_KIT, OFFICIAL_ASSETS } from '../data/ampData';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

function CourseColumn({ indexLabel, categoryTitle, subtitle, priceLabel, groups, anchorId }) {
  return (
    <div
      id={anchorId}
      className="card card-offwhite accent-bar-top"
      style={{ padding: 24, display: 'flex', flexDirection: 'column', height: '100%' }}
    >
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

      <div
        style={{
          display: 'grid',
          gridTemplateRows: 'repeat(2, 1fr)',
          gap: 16,
          marginTop: 20,
          flex: 1,
        }}
      >
        {groups.map((group) => (
          <article
            key={group.id}
            className="card card-light"
            style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}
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

            <Link to={`/adhesion?group=${group.id}`} className="btn btn-dark btn-sm" style={{ marginTop: 'auto' }}>
              <span>S’inscrire en {group.title}</span>
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function Cours() {
  const { isAdmin, hasRole } = useAuth();
  const canEditPricing = isAdmin && hasRole('administrateur', 'president', 'secretaire', 'tresorier');
  const [mobileAgeTab, setMobileAgeTab] = useState('jeunes');
  const [dbCourseGroups, setDbCourseGroups] = useState([]);

  // Interactive Tariff Calculator state (fed by Admin calculator_config)
  const [calcAge, setCalcAge] = useState('10-14 ans');
  const [calcLevel, setCalcLevel] = useState('Débutant');
  const [calcPassSport, setCalcPassSport] = useState(false);
  const [calcCoupDePouce, setCalcCoupDePouce] = useState(false);
  const [calcSelectedOptions, setCalcSelectedOptions] = useState([]);
  const [calcConfig, setCalcConfig] = useState({
    aid_reference_season: '2026-2027',
    pass_sport_amount_cents: 5000,
    coup_de_pouce_amount_cents: 5000,
    options: [
      { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: 2000, has_sizes: true, active: true },
    ],
  });

  useEffect(() => {
    let active = true;
    api
      .get('/api/public/overview')
      .then((res) => {
        if (!active) return;
        if (res?.settings?.calculator_config) {
          setCalcConfig(res.settings.calculator_config);
        }
        if (Array.isArray(res?.course_groups)) {
          setDbCourseGroups(res.course_groups);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const courseGroups = useMemo(() => {
    if (!dbCourseGroups.length) return COURSE_GROUPS;
    return COURSE_GROUPS.map((g) => {
      const targetAge = g.ageCategory === '10-14 ans' ? '10-14' : '15+';
      const targetLevel = g.level === 'Débutant' ? 'debutant' : 'avance';
      const match = dbCourseGroups.find(
        (db) => db.age_category === targetAge && db.level === targetLevel
      );
      if (!match) return g;
      const dbPriceEur = Math.round(Number(match.annual_price_cents || 0) / 100);
      return {
        ...g,
        priceEur: dbPriceEur > 0 ? dbPriceEur : g.priceEur,
        summary: match.description || g.summary,
      };
    });
  }, [dbCourseGroups]);

  const youthGroups = useMemo(
    () => courseGroups.filter((g) => g.ageCategory === '10-14 ans'),
    [courseGroups]
  );
  const adultGroups = useMemo(
    () => courseGroups.filter((g) => g.ageCategory === '+15 ans'),
    [courseGroups]
  );

  const formatSeasonPrice = (groups, fallback) => {
    const prices = groups.map((g) => g.priceEur).filter((p) => p > 0);
    if (!prices.length) return fallback;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} € / saison` : `${min} € - ${max} € / saison`;
  };

  const youthPriceLabel = formatSeasonPrice(youthGroups, '180 € / saison');
  const adultPriceLabel = formatSeasonPrice(adultGroups, '160 € - 180 € / saison');

  const calcGroup = useMemo(() => {
    return (
      courseGroups.find((g) => g.ageCategory === calcAge && g.level === calcLevel) ||
      courseGroups[0]
    );
  }, [courseGroups, calcAge, calcLevel]);

  const activeOptions = (calcConfig.options || []).filter((o) => o.active !== false);
  const toggleCalcOption = (optId) => {
    setCalcSelectedOptions((prev) =>
      prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
    );
  };

  const passSportEur = (Number(calcConfig.pass_sport_amount_cents) || 5000) / 100;
  const coupDePouceEur = (Number(calcConfig.coup_de_pouce_amount_cents) || 5000) / 100;
  const calcBase = calcGroup.priceEur;
  const calcOptionsList = activeOptions.filter((o) => calcSelectedOptions.includes(o.id));
  const calcOptionsTotal = calcOptionsList.reduce((sum, o) => sum + (Number(o.price_cents) || 0) / 100, 0);
  const calcAidTotal = (calcPassSport ? passSportEur : 0) + (calcCoupDePouce ? coupDePouceEur : 0);
  const calcNet = Math.max(0, calcBase + calcOptionsTotal - calcAidTotal);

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
            Deux entraînements par semaine par groupe, encadrés par nos bénévoles diplômés FPK,
            principalement en extérieur (accessibles en tramway).
          </p>
        </div>
      </section>

      {/* Side-by-Side Comparative Layout: 10-14 ans vs +15 ans */}
      <section className="section-sm band-light">
        <div className="container">
          <div className="t4-mobile-tabs" role="tablist" aria-label="Catégorie d’âge">
            <button
              type="button"
              role="tab"
              aria-selected={mobileAgeTab === 'jeunes'}
              className={`t4-mobile-tabs__btn${mobileAgeTab === 'jeunes' ? ' is-active' : ''}`}
              onClick={() => setMobileAgeTab('jeunes')}
            >
              10–14 ans
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileAgeTab === 'adultes'}
              className={`t4-mobile-tabs__btn${mobileAgeTab === 'adultes' ? ' is-active' : ''}`}
              onClick={() => setMobileAgeTab('adultes')}
            >
              +15 ans
            </button>
          </div>

          <div className="grid grid-2" style={{ gap: 24, alignItems: 'stretch' }}>
            <div className={`t4-tab-panel--desktop-always${mobileAgeTab === 'jeunes' ? ' is-active' : ''}`}>
              <CourseColumn
                anchorId="jeunes"
                indexLabel="01"
                subtitle="Catégorie Jeunes"
                categoryTitle="Cours 10 - 14 ans"
                priceLabel={youthPriceLabel}
                groups={youthGroups}
              />
            </div>
            <div className={`t4-tab-panel--desktop-always${mobileAgeTab === 'adultes' ? ' is-active' : ''}`}>
              <CourseColumn
                anchorId="adultes"
                indexLabel="02"
                subtitle="Lycéens & Adultes"
                categoryTitle="Cours +15 ans"
                priceLabel={adultPriceLabel}
                groups={adultGroups}
              />
            </div>
          </div>

          {/* High-Visibility Pass'Sport & Coup de Pouce Banner right below comparison */}
          <div className="editorial-banner mt-4">
            <div className="flex-between t4-aid-banner__row">
              <div className="t4-aid-banner__copy">
                <div className="eyebrow">
                  <Tag size={13} />
                  <span>Aides Financières &amp; Réductions Immédiates</span>
                </div>
                <h2 className="display-md mt-1">
                  Pass’Sport &amp; Coup de Pouce Jeune acceptés
                </h2>
                <p className="text-muted-dark mt-1" style={{ fontSize: '0.94rem', marginBottom: 0 }}>
                  Saisissez votre code Pass’Sport ou Coup de Pouce Jeune lors de votre adhésion en
                  ligne : une empreinte bancaire du montant total est effectuée, puis le montant
                  réduit est validé sous 7 jours maximum après vérification par l’équipe AMP.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  document.getElementById('calculateur')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="btn btn-primary btn-lg"
              >
                <Calculator size={16} />
                <span>Calculer mon tarif</span>
              </button>
            </div>
          </div>

          {/* Interactive Tariff Calculator */}
          <div id="calculateur" className="t4-calc-shell mt-4">
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
              <div>
                <div className="eyebrow eyebrow--light">Simulateur rapide</div>
                <h2 className="display-md mt-1">Calculer mon tarif estimé</h2>
              </div>
              <span className="badge badge-accent-light font-mono">
                {calcGroup.title}
              </span>
            </div>

            <div className="t4-calc-grid">
              <div className="t4-calc-controls">
                <div className="t4-calc-selectors">
                  <div>
                    <div className="field-label mb-1">1. Groupe d’âge</div>
                    <div className="t4-calc-seg">
                      {['10-14 ans', '+15 ans'].map((age) => (
                        <button
                          key={age}
                          type="button"
                          onClick={() => setCalcAge(age)}
                          className={`t4-calc-seg-btn${calcAge === age ? ' is-active' : ''}`}
                        >
                          {age}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="field-label mb-1">2. Niveau</div>
                    <div className="t4-calc-seg">
                      {['Débutant', 'Avancé'].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setCalcLevel(lvl)}
                          className={`t4-calc-seg-btn${calcLevel === lvl ? ' is-active' : ''}`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="field-label mb-1">
                    3. Aides ({calcConfig.aid_reference_season || '2026-2027'})
                  </div>
                  <div className="t4-calc-list">
                    <label className={`t4-calc-row${calcPassSport ? ' is-checked' : ''}`}>
                      <span className="t4-calc-row__left">
                        <input
                          type="checkbox"
                          checked={calcPassSport}
                          onChange={(e) => setCalcPassSport(e.target.checked)}
                        />
                        <span>
                          <strong>Pass’Sport</strong>{' '}
                          <span className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                            (montant {calcConfig.aid_reference_season || '2026-2027'})
                          </span>
                        </span>
                      </span>
                      <span className="t4-calc-row__right">
                        <span className="font-mono text-accent-light" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                          -{passSportEur} €
                        </span>
                        <a
                          href="https://pass.sports.gouv.fr"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="t4-calc-ext"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Éligibilité ↗
                        </a>
                      </span>
                    </label>

                    <label className={`t4-calc-row${calcCoupDePouce ? ' is-checked' : ''}`}>
                      <span className="t4-calc-row__left">
                        <input
                          type="checkbox"
                          checked={calcCoupDePouce}
                          onChange={(e) => setCalcCoupDePouce(e.target.checked)}
                        />
                        <span>
                          <strong>Coup de Pouce Jeune</strong>{' '}
                          <span className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                            (montant {calcConfig.aid_reference_season || '2026-2027'})
                          </span>
                        </span>
                      </span>
                      <span className="t4-calc-row__right">
                        <span className="font-mono text-accent-light" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                          -{coupDePouceEur} €
                        </span>
                        <a
                          href="https://www.montpellier.fr"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="t4-calc-ext"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Demande ↗
                        </a>
                      </span>
                    </label>
                  </div>
                </div>

                {activeOptions.length > 0 && (
                  <div>
                    <div className="field-label mb-1">4. Options complémentaires</div>
                    <div className="t4-calc-list">
                      {activeOptions.map((opt) => {
                        const optEur = (Number(opt.price_cents) || 0) / 100;
                        const checked = calcSelectedOptions.includes(opt.id);
                        return (
                          <label key={opt.id} className={`t4-calc-row${checked ? ' is-checked' : ''}`}>
                            <span className="t4-calc-row__left">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCalcOption(opt.id)}
                              />
                              <span>
                                <strong>{opt.label}</strong>
                              </span>
                            </span>
                            <span className="font-mono text-accent-light" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                              +{optEur} €
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="t4-calc-summary">
                <div>
                  <div className="eyebrow eyebrow--light">Résultat estimé</div>
                  <div className="t4-calc-lines mt-3">
                    <div className="flex-between">
                      <span className="text-muted-light">Cotisation {calcGroup.title}</span>
                      <span className="font-mono">{calcBase} €</span>
                    </div>
                    {calcOptionsList.map((opt) => (
                      <div key={opt.id} className="flex-between">
                        <span className="text-muted-light">Option {opt.label}</span>
                        <span className="font-mono">+{(Number(opt.price_cents) || 0) / 100} €</span>
                      </div>
                    ))}
                    {calcAidTotal > 0 && (
                      <div className="flex-between text-accent-light">
                        <span>Aides ({calcConfig.aid_reference_season || '2026-2027'})</span>
                        <span className="font-mono">-{calcAidTotal} €</span>
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="t4-calc-total">
                    <strong>Total estimé</strong>
                    <span className="t4-calc-total__price">{calcNet} €</span>
                  </div>
                  {calcAidTotal > 0 && (
                    <p className="text-muted-light" style={{ fontSize: '0.78rem', margin: 0, lineHeight: 1.45 }}>
                      Empreinte bancaire de {calcBase + calcOptionsTotal} € à l’inscription ; montant
                      réduit validé sous 7 jours max après vérification.
                    </p>
                  )}
                  <Link
                    to={`/adhesion?group=${calcGroup.id}${calcSelectedOptions.length > 0 ? `&options=${encodeURIComponent(calcSelectedOptions.join(','))}` : ''}`}
                    className="btn btn-primary"
                    style={{ width: '100%' }}
                  >
                    <span>M’inscrire avec cette formule</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
          {/* Compact Included Kit strip */}
          <div className="card card-offwhite mt-4 t4-cours-kit" style={{ padding: '18px 22px' }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
              <div className="flex-row" style={{ gap: 16, flexWrap: 'wrap' }}>
                <span className="eyebrow eyebrow--light" style={{ marginRight: 4 }}>Inclus dans chaque cotisation :</span>
                {INCLUDED_KIT.map((item) => (
                  <span key={item} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                    <Check size={15} className="text-accent-light" />
                    <span>{item}</span>
                  </span>
                ))}
              </div>
              <Link to="/carte-des-spots-et-voyages" className="btn btn-sm btn-outline-light">
                <span>Voir les spots sur la carte</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
