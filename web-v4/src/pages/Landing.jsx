import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, UserPlus, MapPin, Sparkles } from 'lucide-react';
import { OFFICIAL_ASSETS } from '../data/ampData';

export default function Landing() {
  return (
    <>
      <section className="t4-hero">
        <div className="container t4-hero__grid">
          <div>
            <h1>
              <span
                style={{
                  display: 'block',
                  fontSize: '0.58em',
                  fontWeight: 700,
                  letterSpacing: '0.02em',
                  marginBottom: 4,
                }}
              >
                Association
              </span>
              Montpellier <em>PARKOUR</em>
            </h1>
            <p className="t4-hero__lead">
              Depuis 2009, l&apos;Association Montpellier Parkour (100 % bénévole, affiliée FPK)
              transmet l&apos;art du déplacement en extérieur et au Palais Universitaire des Sports,
              dans un esprit d&apos;entraide et de progression durable.
            </p>
            <div className="t4-hero__ctas">
              <Link to="/cours-et-tarifs" className="btn btn-primary">
                Découvrir les cours &amp; tarifs
              </Link>
              <Link to="/adhesion?group=10-14-deb" className="btn btn-outline-light">
                Démarrer mon inscription
              </Link>
            </div>

            <div className="t4-hero__kpis">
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

          <div className="t4-hero__media">
            <img
              src={OFFICIAL_ASSETS.hero || '/assets/official/hero-parkour.jpg'}
              alt="Entraînement Montpellier Parkour en extérieur"
            />
            <div className="t4-hero__caption">
              <div>
                <strong>Entraînements encadrés en plein air &amp; gymnase</strong>
                <span>Antigone, Esplanade, Corum &amp; Palais Universitaire</span>
              </div>
              <Link to="/association" className="btn btn-sm btn-outline-light">
                Voir les spots
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="t4-mobile-quickgrid-wrap" aria-label="Accès rapides mobile">
        <div className="container">
          <div className="t4-mobile-quickgrid">
            <Link to="/cours-et-tarifs" className="t4-mobile-quickgrid__item">
              <Calendar size={18} className="text-accent-light" aria-hidden="true" />
              <span>Cours &amp; Tarifs</span>
            </Link>
            <Link to="/adhesion" className="t4-mobile-quickgrid__item">
              <UserPlus size={18} className="text-accent-light" aria-hidden="true" />
              <span>Adhésion</span>
            </Link>
            <Link to="/carte-des-spots-et-voyages" className="t4-mobile-quickgrid__item">
              <MapPin size={18} className="text-accent-light" aria-hidden="true" />
              <span>Spots &amp; Voyages</span>
            </Link>
            <Link to="/stages-et-evenements" className="t4-mobile-quickgrid__item">
              <Sparkles size={18} className="text-accent-light" aria-hidden="true" />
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
              En plein air sur l&apos;architecture montpelliéraine ou en salle équipée, chaque
              séance privilégie la sécurité et le plaisir.
            </p>
          </div>

          <div className="t4-grid-3 t4-mobile-carousel">
            <article className="t4-card">
              <img
                src="/assets/official/activite-cours.jpg"
                alt="Cours hebdomadaires de Parkour"
                className="t4-activity-card__img"
              />
              <div className="t4-activity-card__body">
                <span className="badge badge-accent-light" style={{ alignSelf: 'flex-start' }}>
                  Hebdomadaire
                </span>
                <h3>Cours réguliers à l&apos;année</h3>
                <p>
                  4 groupes de niveaux (10–14 ans et +15 ans) encadrés deux fois par semaine en
                  extérieur et au Palais Universitaire.
                </p>
              </div>
            </article>

            <article className="t4-card">
              <img
                src="/assets/official/activite-demo.jpg"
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
                src="/assets/official/activite-initiation.jpg"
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

          <div className="t4-grid-3 t4-mobile-carousel">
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
                <span className="font-mono" style={{ fontWeight: 700 }}>
                  180 € / an
                </span>
                <Link to="/adhesion?group=10-14-deb" className="btn btn-primary btn-sm">
                  <span>S&apos;inscrire</span>
                  <ArrowRight size={14} />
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
                <span className="font-mono" style={{ fontWeight: 700 }}>
                  160–180 € / an
                </span>
                <Link to="/adhesion?group=15-deb" className="btn btn-primary btn-sm">
                  <span>S&apos;inscrire</span>
                  <ArrowRight size={14} />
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
                <span className="font-mono" style={{ fontWeight: 700 }}>
                  Dès 25 € / stage
                </span>
                <Link to="/stages-et-evenements" className="btn btn-primary btn-sm">
                  <span>Voir les stages</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
