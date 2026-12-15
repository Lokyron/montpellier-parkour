import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  MapPin,
  Ticket,
  Users,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const CATEGORY_LABELS = {
  all: 'Tous',
  stage: 'Stages',
  evenement: 'Événements',
  voyage: 'Voyages AMP',
};

export default function Stages() {
  const { isAuthenticated, user } = useAuth();
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [participantName, setParticipantName] = useState('');
  const [participantEmail, setParticipantEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketResult, setTicketResult] = useState(null);
  const [demoPayment, setDemoPayment] = useState(null);
  const [confirmingDemo, setConfirmingDemo] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/api/events')
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.events;
        setEvents(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setEvents([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      setParticipantName(`${user.firstName || ''} ${user.lastName || ''}`.trim());
      setParticipantEmail(user.email || '');
    }
  }, [user]);

  const sortedEvents = [...events].sort((a, b) => {
    const parseDate = (ev) => {
      const raw = ev.start_date || ev.date || ev.event_date;
      if (!raw) return Number.MAX_SAFE_INTEGER;
      const ts = new Date(raw).getTime();
      return Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts;
    };
    const now = new Date().setHours(0, 0, 0, 0);
    const ta = parseDate(a);
    const tb = parseDate(b);
    const aUpcoming = ta >= now;
    const bUpcoming = tb >= now;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    return aUpcoming ? ta - tb : tb - ta;
  });

  const filteredEvents =
    filter === 'all'
      ? sortedEvents
      : sortedEvents.filter((e) => (e.event_type || e.category || 'stage') === filter);

  const handleOpenModal = (ev) => {
    setSelectedEvent(ev);
    setTicketResult(null);
    setDemoPayment(null);
    setErrorMsg('');
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setSubmitting(true);
    setErrorMsg('');
    setDemoPayment(null);

    try {
      const res = await api.post(`/api/events/${selectedEvent.id}/register`, {
        participant_name: participantName,
        participant_email: participantEmail,
      });

      const firstReg = res?.registrations?.[0];
      if (res?.sessionId?.startsWith('cs_demo_') && firstReg) {
        setDemoPayment({
          sessionId: res.sessionId,
          registration: firstReg,
          finalCents: res.final_cents ?? firstReg.amount_paid_cents ?? 0,
        });
        return;
      }

      if (res?.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }

      setTicketResult(
        firstReg
          ? {
              code: firstReg.ticket_code,
              qrPayload: firstReg.qr_payload,
              eventTitle: selectedEvent.title,
              participantName: firstReg.participant_name,
            }
          : res?.ticket || {
              code: res?.code || `AMP-${selectedEvent.id}-${Date.now().toString(36).toUpperCase()}`,
              eventTitle: selectedEvent.title,
              participantName: participantName || 'Participant',
            }
      );
    } catch (err) {
      if (err.status === 401) {
        setErrorMsg('Veuillez vous connecter à votre compte pour finaliser votre inscription.');
      } else {
        setErrorMsg(err.message || 'Impossible de finaliser la réservation.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDemo = async () => {
    if (!demoPayment) return;
    setConfirmingDemo(true);
    setErrorMsg('');
    try {
      await api.post('/api/payments/demo-confirm', {
        session_id: demoPayment.sessionId,
        type: 'event',
        entity_id: demoPayment.registration.id,
      });
      setTicketResult({
        code: demoPayment.registration.ticket_code,
        qrPayload: demoPayment.registration.qr_payload,
        eventTitle: selectedEvent.title,
        participantName: demoPayment.registration.participant_name,
      });
      setDemoPayment(null);
    } catch (err) {
      setErrorMsg(err.message || 'Erreur confirmation démo.');
    } finally {
      setConfirmingDemo(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Billetterie QR Code - Dès 7 ans</div>
          <h1 className="display-xl mt-2">Stages &amp; Événements</h1>
          <p className="page-hero__lead">
            Stages vacances dès 7 ans, journées spéciales, jams urbaines et voyages associatifs.
            Tarifs préférentiels pour les adhérents AMP et billet QR Code généré instantanément.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          <div className="flex-between mb-3">
            <div className="flex-row">
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`btn btn-sm ${filter === key ? 'btn-dark' : 'btn-outline-light'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {isAuthenticated && (
              <Link to="/espace-membre" className="btn btn-sm btn-outline-light">
                <Ticket size={15} />
                <span>Mes billets QR</span>
              </Link>
            )}
          </div>

          {loading ? (
            <div className="card card-offwhite">Chargement des événements...</div>
          ) : filteredEvents.length === 0 ? (
            <div className="card card-offwhite" style={{ padding: 32, textAlign: 'center' }}>
              <Calendar size={28} className="text-accent-light" style={{ margin: '0 auto 10px' }} />
              <div className="font-display" style={{ textTransform: 'uppercase', fontSize: '1.1rem' }}>
                {events.length === 0
                  ? 'Aucun événement programmé pour le moment'
                  : 'Aucun événement dans cette catégorie'}
              </div>
              <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem', maxWidth: 460, margin: '8px auto 0' }}>
                {events.length === 0
                  ? 'Les prochains stages vacances, jams urbaines et voyages AMP apparaîtront ici dès leur publication.'
                  : 'Essayez une autre catégorie ou affichez tous les événements.'}
              </p>
              {filter !== 'all' && events.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="btn btn-sm btn-dark mt-3"
                >
                  Afficher tous les événements
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-3">
              {filteredEvents.map((ev) => {
                const memberPrice =
                  ev.price_member_cents != null
                    ? ev.price_member_cents / 100
                    : (ev.memberPriceEur ?? ev.member_price_eur ?? 0);
                const nonMemberPrice =
                  ev.price_non_member_cents != null
                    ? ev.price_non_member_cents / 100
                    : (ev.nonMemberPriceEur ?? ev.non_member_price_eur ?? memberPrice);
                const spotsLeft = ev.spots_remaining ?? ev.spotsLeft ?? ev.spots_left ?? ev.capacity;

                return (
                  <article key={ev.id} className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      {ev.image_url && (
                        <div
                          className="img-zoom-wrap"
                          style={{
                            marginBottom: 14,
                            borderRadius: 'var(--radius)',
                            border: '1px solid var(--border-light)',
                          }}
                        >
                          <img
                            src={ev.image_url}
                            alt={ev.title}
                            style={{ width: '100%', height: 200, objectFit: 'cover', display: 'block' }}
                            loading="lazy"
                          />
                        </div>
                      )}
                      <div className="flex-between">
                        <span className="badge badge-accent-light">{ev.event_type || ev.category || 'Stage'}</span>
                        {spotsLeft !== undefined && (
                          <span className="badge badge-neutral-light font-mono">
                            <Users size={12} />
                            <span>{spotsLeft} places</span>
                          </span>
                        )}
                      </div>

                      <h2 className="display-md mt-2" style={{ fontSize: '1.22rem' }}>
                        {ev.title}
                      </h2>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem' }}>
                        {ev.description}
                      </p>

                      <div className="mt-2" style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.86rem' }}>
                        <div className="flex-row text-muted-light">
                          <Calendar size={14} />
                          <span className="font-mono">{ev.start_date || ev.date || ev.event_date}</span>
                        </div>
                        <div className="flex-row text-muted-light">
                          <MapPin size={14} />
                          <span>{ev.location}</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border-light)' }}>
                      <div className="flex-between mb-2">
                        <div>
                          <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                            TARIF ADHÉRENT
                          </div>
                          <div className="font-mono text-accent-light" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                            {memberPrice === 0 ? 'Gratuit' : `${memberPrice} €`}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                            NON-ADHÉRENT
                          </div>
                          <div className="font-mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                            {nonMemberPrice === 0 ? 'Gratuit' : `${nonMemberPrice} €`}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenModal(ev)}
                        className="btn btn-dark"
                        style={{ width: '100%' }}
                      >
                        <Ticket size={16} />
                        <span>Réserver ma place</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Registration / Ticket Modal */}
      {selectedEvent && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="flex-between mb-2">
              <span className="badge badge-accent-light">Inscription &amp; Billet QR</span>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => setSelectedEvent(null)}
              >
                Fermer
              </button>
            </div>

            <h2 className="display-md">{selectedEvent.title}</h2>
            <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem' }}>
              {selectedEvent.start_date || selectedEvent.date || selectedEvent.event_date} - {selectedEvent.location}
            </p>

            {demoPayment ? (
              <div className="mt-3">
                <div className="alert alert-info mb-3">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>
                    Paiement requis ({(demoPayment.finalCents / 100).toFixed(2)} €) - Mode Stripe Démo
                    actif.
                  </span>
                </div>
                {errorMsg && (
                  <div className="alert alert-danger mb-2">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}
                <button
                  type="button"
                  disabled={confirmingDemo}
                  onClick={handleConfirmDemo}
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                >
                  <CheckCircle2 size={16} />
                  <span>
                    {confirmingDemo ? 'Validation...' : 'Confirmer le paiement (Mode Démo)'}
                  </span>
                </button>
              </div>
            ) : ticketResult ? (
              <div className="mt-3" style={{ textAlign: 'center' }}>
                <div className="alert alert-success mb-3" style={{ textAlign: 'left' }}>
                  <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                  <span>Place confirmée ! Présentez ce QR Code à l’encadrant lors du pointage.</span>
                </div>
                <div
                  style={{
                    display: 'inline-block',
                    padding: 16,
                    border: '1px solid var(--border-light-strong)',
                    background: '#FFFFFF',
                  }}
                >
                  <QRCodeSVG value={ticketResult.qrPayload || ticketResult.code || 'AMP-TICKET'} size={172} />
                </div>
                <div className="font-mono mt-2" style={{ fontWeight: 700 }}>
                  {ticketResult.code}
                </div>
                <div className="mt-3">
                  <Link to="/espace-membre" className="btn btn-dark">
                    <span>Voir tous mes billets</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {errorMsg && (
                  <div className="alert alert-danger">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <div>
                      <div>{errorMsg}</div>
                      {!isAuthenticated && (
                        <Link to="/connexion" className="font-mono" style={{ textDecoration: 'underline', fontSize: '0.82rem' }}>
                          Se connecter maintenant
                        </Link>
                      )}
                    </div>
                  </div>
                )}

                <label className="field">
                  <span className="field-label">Nom du participant</span>
                  <input
                    className="input"
                    required
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="Prénom Nom"
                  />
                </label>

                <label className="field">
                  <span className="field-label">E-mail de confirmation</span>
                  <input
                    type="email"
                    className="input"
                    required
                    value={participantEmail}
                    onChange={(e) => setParticipantEmail(e.target.value)}
                    placeholder="vous@exemple.fr"
                  />
                </label>

                <div className="flex-between mt-2" style={{ padding: 12, background: 'var(--bg-offwhite)', border: '1px solid var(--border-light)' }}>
                  <span style={{ fontSize: '0.9rem' }}>
                    Tarif appliqué ({isAuthenticated ? 'Adhérent' : 'Standard'})
                  </span>
                  <strong className="font-mono">
                    {isAuthenticated
                      ? `${
                          selectedEvent.price_member_cents != null
                            ? selectedEvent.price_member_cents / 100
                            : (selectedEvent.memberPriceEur ?? selectedEvent.member_price_eur ?? 0)
                        } €`
                      : `${
                          selectedEvent.price_non_member_cents != null
                            ? selectedEvent.price_non_member_cents / 100
                            : (selectedEvent.nonMemberPriceEur ?? selectedEvent.non_member_price_eur ?? 0)
                        } €`}
                  </strong>
                </div>

                <button type="submit" disabled={submitting} className="btn btn-primary btn-lg">
                  {submitting ? 'Validation...' : 'Confirmer et générer le billet QR'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
