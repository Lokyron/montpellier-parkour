import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Shield, Users, MapPin, ArrowRight, CheckCircle2, Pencil, Compass, Camera, X, Clock, ChevronDown } from 'lucide-react';
import { AMP_VALUES, TEAM_ROSTER, OFFICIAL_ASSETS } from '../data/ampData';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { OrgChartSkeleton } from '../components/Skeleton';

function getInitials(member) {
  const f = (member.first_name || member.name || '').trim()[0] || '';
  const l = (member.last_name || '').trim()[0] || '';
  return (f + l).toUpperCase() || '?';
}

function OrgNode({ member, isBureau, onSelect }) {
  const photoUrl = member.avatar_url || member.image || null;
  const displayRole = member.display_role || member.role;
  return (
    <button
      type="button"
      onClick={() => onSelect(member)}
      className={`t4-org-node${isBureau ? ' t4-org-node--bureau' : ''}`}
      title={`Voir la présentation de ${member.name}`}
    >
      <div className="t4-org-avatar">
        {photoUrl ? (
          <img src={photoUrl} alt={`${member.name} - ${displayRole}`} />
        ) : (
          <span>{getInitials(member)}</span>
        )}
      </div>
      <div className="t4-org-meta">
        <div className="t4-org-name">{member.name}</div>
        <div className="t4-org-role">{displayRole}</div>
      </div>
      <Shield
        size={14}
        className={isBureau ? 'text-accent-light' : 'text-muted-light'}
        style={{ marginLeft: 'auto', flexShrink: 0 }}
      />
    </button>
  );
}

export default function Association() {
  const { user, isAdmin, hasRole } = useAuth();
  const canEditContent = isAdmin && hasRole('super_admin', 'secretaire', 'tresoriere');
  const [team, setTeam] = useState([]);
  const [teamLoaded, setTeamLoaded] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [openTiers, setOpenTiers] = useState({});

  const toggleTier = (key, defaultOpen) => {
    setOpenTiers((prev) => {
      const current = prev[key] !== undefined ? prev[key] : defaultOpen;
      return { ...prev, [key]: !current };
    });
  };

  useEffect(() => {
    if (!selectedMember) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedMember(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMember]);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/api/public/team')
      .then((data) => {
        if (!cancelled && Array.isArray(data?.team)) {
          setTeam(data.team);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTeam(
            TEAM_ROSTER.map((m) => ({
              ...m,
              display_role: m.role,
              avatar_url: m.image,
            }))
          );
        }
      })
      .finally(() => {
        if (!cancelled) setTeamLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const tiers = useMemo(() => {
    const bureau = [];
    const encadrants = [];
    const stagiaires = [];
    const others = new Map();

    for (const m of team) {
      const p = (m.pole || '').trim();
      if (p === 'Bureau' || p === 'Bureau / Encadrement') {
        bureau.push(m);
      } else if (p === 'Encadrement') {
        encadrants.push(m);
      } else if (p === 'Stagiaires' || p === 'Stagiaire') {
        stagiaires.push(m);
      } else if (p) {
        if (!others.has(p)) others.set(p, []);
        others.get(p).push(m);
      } else {
        encadrants.push(m);
      }
    }

    const list = [];
    if (bureau.length > 0) {
      list.push({ key: 'bureau', label: 'Bureau de l’association', members: bureau, isBureau: true });
    }
    if (encadrants.length > 0) {
      list.push({ key: 'encadrement', label: 'Équipe d’encadrement', members: encadrants, isBureau: false });
    }
    if (stagiaires.length > 0) {
      list.push({ key: 'stagiaires', label: 'Stagiaires', members: stagiaires, isBureau: false });
    }
    for (const [label, members] of others.entries()) {
      list.push({ key: label, label, members, isBureau: false });
    }
    return list;
  }, [team]);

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
            transmission du parkour à Montpellier, 100 % bénévole et affiliée à la Fédération de
            Parkour (FPK).
          </p>
        </div>
      </section>

      {/* History & Values */}
      <section className="section band-light">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 36, alignItems: 'center' }}>
            <div>
              <div className="eyebrow eyebrow--light">Histoire &amp; Indépendance</div>
              <h2 className="display-lg mt-1">+ 15 ans de terrain à Montpellier</h2>
              <p className="text-muted-light mt-2">
                Née en 2009 de la volonté de traceurs montpelliérains de structurer une pratique
                responsable et ouverte à tous, l’AMP fonctionne exclusivement grâce à l’engagement
                bénévole de son bureau et de ses encadrants.
              </p>
              <div className="grid grid-2 mt-3 t4-values-grid" style={{ gap: 12 }}>
                {AMP_VALUES.map((v, idx) => (
                  <div key={v.id} className="card card-offwhite accent-bar-left" style={{ padding: 14 }}>
                    <div className="flex-between">
                      <div className="flex-row">
                        <CheckCircle2 size={15} className="text-accent-light" />
                        <strong className="font-display" style={{ textTransform: 'uppercase', fontSize: '0.9rem' }}>
                          {v.title}
                        </strong>
                      </div>
                      <span className="font-mono text-muted-light" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex-row mt-3" style={{ gap: 10, flexWrap: 'wrap' }}>
                <Link to="/cest-quoi-le-parkour" className="btn btn-outline-light btn-sm">
                  <Compass size={14} />
                  <span>C’est quoi le Parkour ? (FPK vs FIG)</span>
                </Link>
                <Link to="/carte-des-spots-et-voyages" className="btn btn-primary btn-sm">
                  <MapPin size={14} />
                  <span>Explorer la carte des spots &amp; voyages</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            <div
              className="img-zoom-wrap"
              style={{
                borderRadius: 18,
                border: '1px solid var(--border-light)',
                height: 330,
              }}
            >
              <img
                src={OFFICIAL_ASSETS.group}
                alt="Collectif Association Montpellier Parkour"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Team Roster - Organigramme horizontal dynamique */}
      <section className="section band-warm">
        <div className="container">
          <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div className="eyebrow eyebrow--light">Bureau &amp; Encadrants</div>
              <h2 className="display-lg mt-1">L’équipe bénévole</h2>
            </div>
            <div className="badge badge-accent-light">
              <Users size={14} />
              <span>{team.length} membres engagés</span>
            </div>
          </div>

          {user && user.role && user.role !== 'membre' && !user.avatar_url && (
            <div className="alert alert-warning flex-between mb-3" style={{ gap: 12, flexWrap: 'wrap' }}>
              <div className="flex-row" style={{ gap: 10 }}>
                <Camera size={17} />
                <span>
                  Vous n’avez pas encore de photo de profil. Ajoutez-en une pour qu’elle s’affiche
                  dans votre bulle sur l’organigramme.
                </span>
              </div>
              <Link to="/espace-membre" className="btn btn-sm btn-primary">
                Ajouter ma photo
              </Link>
            </div>
          )}

          {!teamLoaded && team.length === 0 ? (
            <OrgChartSkeleton />
          ) : (
            <div className="t4-org-wrap">
              {tiers.map((tier, idx) => {
                const isTierOpen = openTiers[tier.key] !== undefined ? openTiers[tier.key] : idx === 0;
                return (
                  <div key={tier.key} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    {idx > 0 && <div className="t4-org-connector" aria-hidden="true" />}
                    <div className={`t4-org-tier${isTierOpen ? ' is-open' : ''}`}>
                      <button
                        type="button"
                        className="t4-org-tier-label t4-org-tier-toggle"
                        onClick={() => toggleTier(tier.key, idx === 0)}
                        aria-expanded={isTierOpen}
                      >
                        <span>{tier.label}</span>
                        <ChevronDown
                          size={14}
                          className={`t4-org-tier-chevron${isTierOpen ? ' is-open' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                      <div className="t4-org-row">
                        {tier.members.map((member) => (
                          <OrgNode
                            key={member.id || member.name}
                            member={member}
                            isBureau={tier.isBureau}
                            onSelect={setSelectedMember}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {selectedMember &&
        createPortal(
          <div
            className="modal-backdrop"
            onClick={() => setSelectedMember(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 20, 30, 0.65)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
              zIndex: 1200,
            }}
          >
            <div
              className="modal-panel card card-light"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 740,
                padding: 0,
                overflow: 'hidden',
                borderRadius: 20,
                position: 'relative',
              }}
            >
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                aria-label="Fermer"
                style={{
                  position: 'absolute',
                  top: 14,
                  right: 14,
                  zIndex: 2,
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid var(--t4-border, #e2e8f0)',
                  background: 'rgba(255, 255, 255, 0.92)',
                  color: 'var(--t4-ink, #141821)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                }}
              >
                <X size={16} />
              </button>

              <div className="t4-member-modal-grid">
                <div className="t4-member-modal-photo">
                  {selectedMember.avatar_url || selectedMember.image ? (
                    <img
                      src={selectedMember.avatar_url || selectedMember.image}
                      alt={selectedMember.name}
                    />
                  ) : (
                    <div
                      style={{
                        width: 110,
                        height: 110,
                        borderRadius: '50%',
                        background: 'var(--t4-azure)',
                        color: '#fff',
                        display: 'grid',
                        placeItems: 'center',
                        fontFamily: 'var(--font-display)',
                        fontSize: '2.2rem',
                        fontWeight: 800,
                      }}
                    >
                      {getInitials(selectedMember)}
                    </div>
                  )}
                </div>

                <div className="t4-member-modal-body">
                  <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap', paddingRight: 36 }}>
                    <span className="badge badge-accent-light">
                      <Shield size={13} />
                      <span>{selectedMember.pole || 'Équipe AMP'}</span>
                    </span>
                    {selectedMember.parkour_since && (
                      <span className="badge badge-neutral-light">
                        <Clock size={13} />
                        <span>{selectedMember.parkour_since}</span>
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="display-lg" style={{ margin: 0, fontSize: '1.65rem' }}>
                      {selectedMember.first_name || selectedMember.name}{' '}
                      {selectedMember.last_name && selectedMember.last_name !== 'AMP'
                        ? selectedMember.last_name
                        : ''}
                    </h3>
                    <div
                      className="text-accent-light"
                      style={{ fontWeight: 600, fontSize: '0.98rem', marginTop: 3 }}
                    >
                      {selectedMember.display_role || selectedMember.role}
                    </div>
                  </div>

                  <div
                    style={{
                      borderTop: '1px solid var(--t4-border, #e5e7eb)',
                      paddingTop: 14,
                    }}
                  >
                    <p
                      className="text-muted-light"
                      style={{ margin: 0, lineHeight: 1.65, fontSize: '0.95rem' }}
                    >
                      {selectedMember.team_bio ||
                        'Membre bénévole engagé au sein de l’Association Montpellier Parkour pour transmettre la discipline dans un esprit d’entraide et de progression.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
