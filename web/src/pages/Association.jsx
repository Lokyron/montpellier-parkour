import { Link } from 'react-router-dom';
import { Shield, Users, MapPin, Compass, ArrowRight, CheckCircle2, Pencil } from 'lucide-react';
import { AMP_VALUES, TEAM_ROSTER, MONTPELLIER_SPOTS, OFFICIAL_ASSETS } from '../data/ampData';
import { useAuth } from '../context/AuthContext';

export default function Association() {
  const { isAdmin, hasRole } = useAuth();
  const canEditContent = isAdmin && hasRole('super_admin', 'secretaire', 'tresoriere');

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div className="eyebrow">Fondée en 2009 - 100 % Bénévole</div>
            {canEditContent && (
              <Link to="/admin?tab=content" className="admin-inline-edit-btn">
                <Pencil size={13} />
                <span>Éditer cette section</span>
              </Link>
            )}
          </div>
          <h1 className="display-xl mt-2">L’Association AMP</h1>
          <p className="page-hero__lead">
            Montpellier Parkour (AMP) est une association loi 1901 dédiée à la pratique et à la
            transmission du Parkour à Montpellier depuis 2009, sans esprit de compétition ni
            logique commerciale.
          </p>
        </div>
      </section>

      {/* History & FPK Philosophy */}
      <section className="section band-light">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 40, alignItems: 'start' }}>
            <div>
              <div className="eyebrow eyebrow--light">Histoire &amp; Indépendance</div>
              <h2 className="display-lg mt-1">15+ ans de terrain à Montpellier</h2>
              <p className="text-muted-light mt-2">
                Née en 2009 de la volonté de traceurs montpelliérains de structurer une pratique
                responsable et ouverte à tous, l’AMP fonctionne exclusivement grâce à l’engagement
                bénévole de son bureau et de ses encadrants.
              </p>
              <p className="text-muted-light mt-2">
                Chaque saison, l’association accueille jeunes et adultes sur les spots emblématiques
                de la ville ainsi qu’au Palais Universitaire des sports, avec un accent fort sur la
                sécurité, la progression durable et la solidarité entre pratiquants.
              </p>
              <div className="grid grid-2 mt-3" style={{ gap: 12 }}>
                {AMP_VALUES.map((v, idx) => (
                  <div key={v.id} className="card card-offwhite accent-bar-left" style={{ padding: 16 }}>
                    <div className="flex-between">
                      <div className="flex-row">
                        <CheckCircle2 size={16} className="text-accent-light" />
                        <strong className="font-display" style={{ textTransform: 'uppercase' }}>
                          {v.title}
                        </strong>
                      </div>
                      <span className="font-mono text-muted-light" style={{ fontSize: '0.75rem', fontWeight: 700 }}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card card-warm" style={{ padding: 32 }}>
              <div className="flex-between" style={{ alignItems: 'center' }}>
                <div className="eyebrow">Affiliation Fédérale</div>
                <img
                  src={OFFICIAL_ASSETS.logos.fpk}
                  alt="Logo Fédération de Parkour (FPK)"
                  style={{
                    height: 32,
                    width: 'auto',
                    backgroundColor: '#FFFFFF',
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--border-light)',
                  }}
                />
              </div>
              <h2 className="display-md mt-1">Pourquoi la FPK plutôt que la FIG ?</h2>
              <p className="text-muted-light mt-2" style={{ fontSize: '0.95rem' }}>
                Montpellier Parkour est affiliée à la <strong>Fédération de Parkour (FPK)</strong>,
                créée par et pour les pratiquants afin de préserver l’identité de la discipline.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 20 }}>
                <div style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 14 }}>
                  <div className="font-mono text-accent-light" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    FPK - ESPRIT ORIGINEL
                  </div>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.88rem', margin: 0 }}>
                    Pratique non compétitive centrée sur l’entraide, la maîtrise de soi et la
                    formation d’encadrants issus du terrain.
                  </p>
                </div>
                <div style={{ borderLeft: '3px solid var(--border-light-strong)', paddingLeft: 14 }}>
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    CONTRASTE FIG (GYMNASTIQUE)
                  </div>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.88rem', margin: 0 }}>
                    À l’inverse d’une approche purement compétitive et standardisée en salle, la
                    FPK défend l’adaptabilité urbaine et l’éthique de l’art du déplacement.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid mt-4" style={{ gridTemplateColumns: '1.35fr 1fr', gap: 20 }}>
            <div
              className="img-zoom-wrap"
              style={{
                borderRadius: 'var(--radius)',
                border: '1px solid var(--border-light)',
                height: 270,
              }}
            >
              <img
                src={OFFICIAL_ASSETS.history}
                alt="Histoire du Parkour à Montpellier"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div
              className="img-zoom-wrap"
              style={{
                borderRadius: 'var(--radius)',
                border: '1px solid var(--border-light)',
                height: 270,
              }}
            >
              <img
                src={OFFICIAL_ASSETS.group}
                alt="Photo de groupe Montpellier Parkour"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Full Team Roster */}
      <section className="section band-offwhite" style={{ borderTop: '1px solid var(--border-light)' }}>
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow eyebrow--light">Bureau &amp; Encadrement</div>
              <h2 className="display-lg mt-1">L’équipe bénévole</h2>
            </div>
            <span className="badge badge-accent-light">
              <Users size={14} />
              <span>{TEAM_ROSTER.length} membres actifs</span>
            </span>
          </div>

          <div className="grid grid-4">
            {TEAM_ROSTER.map((member) => (
              <div
                key={member.name}
                className="card card-light accent-bar-top"
                style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
              >
                <div
                  className="img-zoom-wrap"
                  style={{
                    height: 230,
                    backgroundColor: '#090A0F',
                    borderBottom: '1px solid var(--border-light)',
                  }}
                >
                  <img
                    src={member.image}
                    alt={`${member.name} - ${member.role}`}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'center top',
                      display: 'block',
                    }}
                  />
                </div>
                <div style={{ padding: 18, flex: 1 }}>
                  <div className="flex-between">
                    <span className="badge badge-neutral-light">{member.pole}</span>
                    <Shield size={16} className="text-accent-light" />
                  </div>
                  <h3 className="display-md mt-2" style={{ fontSize: '1.25rem' }}>
                    {member.name}
                  </h3>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem', margin: 0 }}>
                    {member.role}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Spots & Travel Maps */}
      <section className="section band-warm">
        <div className="container">
          <div className="flex-between mb-3">
            <div>
              <div className="eyebrow">Terrains d’entraînement</div>
              <h2 className="display-lg mt-1">Spots &amp; Accès Tramway</h2>
            </div>
            <Link to="/cours" className="btn btn-outline-light">
              <span>Voir les créneaux</span>
              <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grid grid-2">
            {MONTPELLIER_SPOTS.map((spot, idx) => (
              <div key={spot.name} className="card card-light accent-bar-left">
                <div className="flex-between">
                  <div className="flex-row">
                    <MapPin size={18} className="text-accent-light" />
                    <h3 className="display-md" style={{ fontSize: '1.15rem' }}>
                      {spot.name}
                    </h3>
                  </div>
                  <span className="index-num" style={{ fontSize: '1.5rem' }}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                </div>
                <div className="font-mono text-accent-light mt-2" style={{ fontSize: '0.82rem' }}>
                  <Compass size={13} style={{ display: 'inline', marginRight: 6 }} />
                  {spot.tram}
                </div>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem', marginBottom: 0 }}>
                  {spot.focus}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
