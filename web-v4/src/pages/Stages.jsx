import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Ticket,
  Users,
  CheckCircle2,
  AlertCircle,
  X,
  List,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api';
import { useRealtimeTopic } from '../lib/realtime';
import { useAuth } from '../context/AuthContext';
import { EventsSkeleton } from '../components/Skeleton';
import StripeEmbeddedModal from '../components/StripeEmbeddedModal';

const CATEGORY_LABELS = {
  all: 'Tous',
  stage: 'Stages',
  evenement_special: 'Événements spéciaux',
  sortie: 'Sorties (info)',
};

const CATEGORY_META = {
  stage: { label: 'Stage', dot: '#0284C7', bg: '#E0F2FE', color: '#0369A1' },
  evenement_special: { label: 'Événement spécial', dot: '#9333EA', bg: '#F3E8FF', color: '#7E22CE' },
  sortie: { label: 'Sortie (info membres)', dot: '#059669', bg: '#D1FAE5', color: '#047857' },
};

function getEventTypeKey(ev) {
  const raw = String(ev?.event_type || ev?.category || 'stage').toLowerCase();
  if (raw === 'sortie') return 'sortie';
  if (raw === 'evenement_special' || raw.includes('evenement') || raw.includes('événement') || raw.includes('voyage') || raw === 'ag' || raw === 'interclub') {
    return 'evenement_special';
  }
  return 'stage';
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS_SHORT = ['JAN', 'FÉV', 'MAR', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛ', 'SEP', 'OCT', 'NOV', 'DÉC'];

function parseEventDate(ev) {
  const raw = ev?.start_date || ev?.date || ev?.event_date;
  if (!raw) return null;
  const isoMatch = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function toDateKey(d) {
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatEventTime(ev) {
  const start = (ev?.start_time || '').trim();
  const end = (ev?.end_time || '').trim();
  if (start && end) return `${start} - ${end}`;
  if (start) return `À partir de ${start}`;
  return '';
}

function getMondayOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = (day + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export default function Stages() {
  const { isAuthenticated, user } = useAuth();
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [calendarView, setCalendarView] = useState('month');
  const [mobileView, setMobileView] = useState('list');
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(new Date()));
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [closingModal, setClosingModal] = useState(false);
  const [participantName, setParticipantName] = useState('');
  const [participantEmail, setParticipantEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketResult, setTicketResult] = useState(null);
  const [demoPayment, setDemoPayment] = useState(null);
  const [confirmingDemo, setConfirmingDemo] = useState(false);
  const [embeddedStripe, setEmbeddedStripe] = useState(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useRealtimeTopic(['events', 'event_registrations'], () => {
    api
      .get('/api/events')
      .then((data) => setEvents(data?.events || []))
      .catch(() => {});
  });

  useEffect(() => {
    let active = true;
    api
      .get('/api/events')
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.events;
        const safeList = Array.isArray(list) ? list : [];
        setEvents(safeList);

        // Position calendar on the first upcoming event month if available
        const nowTs = new Date().setHours(0, 0, 0, 0);
        const upcoming = safeList
          .map((ev) => parseEventDate(ev))
          .filter((d) => d && d.getTime() >= nowTs)
          .sort((a, b) => a.getTime() - b.getTime());
        if (upcoming.length > 0) {
          setViewMonth(new Date(upcoming[0].getFullYear(), upcoming[0].getMonth(), 1));
          setWeekStart(getMondayOfWeek(upcoming[0]));
        }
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

  const sortedEvents = useMemo(() => {
    const now = new Date().setHours(0, 0, 0, 0);
    return [...events].sort((a, b) => {
      const da = parseEventDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const db = parseEventDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const aUp = da >= now;
      const bUp = db >= now;
      if (aUp !== bUp) return aUp ? -1 : 1;
      return aUp ? da - db : db - da;
    });
  }, [events]);

  const filteredEvents = useMemo(() => {
    return filter === 'all'
      ? sortedEvents
      : sortedEvents.filter((e) => getEventTypeKey(e) === filter);
  }, [sortedEvents, filter]);

  const eventsByDate = useMemo(() => {
    const map = {};
    for (const ev of filteredEvents) {
      const d = parseEventDate(ev);
      if (!d) continue;
      const key = toDateKey(d);
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [filteredEvents]);

  const calendarCells = useMemo(() => {
    if (calendarView === 'week') {
      const cells = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
        cells.push({
          date: d,
          key: toDateKey(d),
          isOutside: false,
        });
      }
      return cells;
    }

    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const startDate = new Date(year, month, 1 - startOffset);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      cells.push({
        date: d,
        key: toDateKey(d),
        isOutside: d.getMonth() !== month,
      });
    }
    return cells;
  }, [calendarView, viewMonth, weekStart]);

  const todayKey = toDateKey(new Date());
  const monthLabel =
    calendarView === 'week'
      ? `Semaine du ${weekStart.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} au ${new Date(
          weekStart.getFullYear(),
          weekStart.getMonth(),
          weekStart.getDate() + 6
        ).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`
      : viewMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  const handleOpenModal = (ev) => {
    setClosingModal(false);
    setSelectedEvent(ev);
    setTicketResult(null);
    setDemoPayment(null);
    setPromoCode('');
    setPromoApplied(null);
    setPromoError('');
    setErrorMsg('');
  };

  const handleCloseModal = () => {
    if (!selectedEvent || closingModal) return;
    setClosingModal(true);
    setTimeout(() => {
      setSelectedEvent(null);
      setClosingModal(false);
    }, 190);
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
        promo_code: promoApplied?.code || promoCode.trim() || undefined,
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

      if (res?.clientSecret && firstReg) {
        setEmbeddedStripe({
          clientSecret: res.clientSecret,
          sessionId: res.sessionId,
          title: `Inscription — ${selectedEvent.title}`,
          subtitle: `${((res.final_cents ?? firstReg.amount_paid_cents ?? 0) / 100).toFixed(2)} €`,
          firstReg,
          eventTitle: selectedEvent.title,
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

  const getPricing = (ev) => {
    const memberPrice =
      ev.price_member_cents != null
        ? ev.price_member_cents / 100
        : (ev.memberPriceEur ?? ev.member_price_eur ?? 0);
    const nonMemberPrice =
      ev.price_non_member_cents != null
        ? ev.price_non_member_cents / 100
        : (ev.nonMemberPriceEur ?? ev.non_member_price_eur ?? memberPrice);
    const spotsLeft = ev.spots_remaining ?? ev.spotsLeft ?? ev.spots_left ?? ev.capacity;
    return { memberPrice, nonMemberPrice, spotsLeft };
  };

  return (
    <>
      <section className="page-hero" style={{ padding: '42px 0 34px' }}>
        <div className="container">
          <div className="eyebrow">Calendrier &amp; Billetterie QR - Dès 7 ans</div>
          <h1 className="display-xl mt-2">Stages &amp; Événements</h1>
          <p className="page-hero__lead">
            Repérez les prochains stages vacances, jams et voyages sur le calendrier, puis cliquez
            sur un événement pour afficher tous les détails et réserver votre billet QR.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div className="flex-row" style={{ flexWrap: 'wrap' }}>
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
            <EventsSkeleton />
          ) : (
            <>
              <div className="mp-mobile-segmented mp-only-960 mb-3" role="tablist" aria-label="Mode d'affichage des événements">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileView === 'list'}
                  className={`mp-mobile-segmented__btn${mobileView === 'list' ? ' is-active' : ''}`}
                  onClick={() => setMobileView('list')}
                >
                  <List size={15} />
                  <span>Liste</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileView === 'calendar'}
                  className={`mp-mobile-segmented__btn${mobileView === 'calendar' ? ' is-active' : ''}`}
                  onClick={() => setMobileView('calendar')}
                >
                  <Calendar size={15} />
                  <span>Calendrier</span>
                </button>
              </div>

              <div className={`t4-events-layout is-mobile-${mobileView}`}>
              {/* Calendrier à gauche */}
              <div className="t4-calendar-card">
                <div className="t4-calendar-head" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <div className="t4-calendar-title">{monthLabel}</div>
                  <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <div
                      className="flex-row"
                      style={{
                        gap: 2,
                        padding: 2,
                        background: 'var(--t4-stone)',
                        border: '1px solid var(--t4-border)',
                        borderRadius: 8,
                      }}
                    >
                      <button
                        type="button"
                        className={`btn btn-sm ${calendarView === 'month' ? 'btn-dark' : 'btn-ghost'}`}
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        onClick={() => setCalendarView('month')}
                      >
                        Mois
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${calendarView === 'week' ? 'btn-dark' : 'btn-ghost'}`}
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        onClick={() => {
                          setCalendarView('week');
                          setWeekStart(getMondayOfWeek(viewMonth));
                        }}
                      >
                        Semaine
                      </button>
                    </div>

                    {calendarView === 'week' && (
                      <input
                        type="date"
                        className="input font-mono"
                        aria-label="Sélectionner une semaine"
                        title="Choisir une date pour afficher sa semaine"
                        value={toDateKey(weekStart)}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const [y, m, d] = e.target.value.split('-').map(Number);
                          const picked = new Date(y, m - 1, d);
                          setWeekStart(getMondayOfWeek(picked));
                          setViewMonth(new Date(y, m - 1, 1));
                        }}
                        style={{ padding: '4px 8px', fontSize: '0.76rem', width: 'auto', height: 32 }}
                      />
                    )}

                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => {
                        if (calendarView === 'week') {
                          setWeekStart((w) => new Date(w.getFullYear(), w.getMonth(), w.getDate() - 7));
                        } else {
                          setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1));
                        }
                      }}
                      aria-label={calendarView === 'week' ? 'Semaine précédente' : 'Mois précédent'}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => {
                        const now = new Date();
                        setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                        setWeekStart(getMondayOfWeek(now));
                      }}
                    >
                      Aujourd&apos;hui
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => {
                        if (calendarView === 'week') {
                          setWeekStart((w) => new Date(w.getFullYear(), w.getMonth(), w.getDate() + 7));
                        } else {
                          setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1));
                        }
                      }}
                      aria-label={calendarView === 'week' ? 'Semaine suivante' : 'Mois suivant'}
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>

                <div className="t4-calendar-weekdays">
                  {WEEKDAYS.map((day) => (
                    <div key={day} className="t4-calendar-weekday">
                      {day}
                    </div>
                  ))}
                </div>

                <div key={`${calendarView}-${calendarView === 'week' ? weekStart.getTime() : viewMonth.getTime()}`} className="t4-calendar-grid">
                  {calendarCells.map((cell) => {
                    const dayEvents = eventsByDate[cell.key] || [];
                    const visibleEvents = calendarView === 'week' ? dayEvents : dayEvents.slice(0, 2);
                    return (
                      <div
                        key={cell.key}
                        className={`t4-calendar-cell${cell.isOutside ? ' is-outside' : ''}${
                          cell.key === todayKey ? ' is-today' : ''
                        }${dayEvents.length > 0 ? ' has-events' : ''}`}
                        style={calendarView === 'week' ? { minHeight: 150 } : undefined}
                      >
                        <span className="t4-calendar-daynum">{cell.date.getDate()}</span>
                        {visibleEvents.map((ev) => {
                          const typeKey = getEventTypeKey(ev);
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              className={`t4-calendar-pill t4-calendar-pill--${typeKey}`}
                              onClick={() => handleOpenModal(ev)}
                              title={`${CATEGORY_META[typeKey].label} : ${ev.title}`}
                            >
                              {ev.title}
                            </button>
                          );
                        })}
                        {calendarView === 'month' && dayEvents.length > 2 && (
                          <span className="font-mono" style={{ fontSize: '0.66rem', color: 'var(--t4-muted)' }}>
                            +{dayEvents.length - 2} autre(s)
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="t4-calendar-legend" aria-label="Légende du calendrier">
                  <span className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                    Légende :
                  </span>
                  {Object.entries(CATEGORY_META).map(([key, meta]) => (
                    <span key={key} className="t4-calendar-legend__item">
                      <span
                        className="t4-calendar-legend__dot"
                        style={{ backgroundColor: meta.dot }}
                      />
                      <span>{CATEGORY_LABELS[key]}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Liste compacte à droite */}
              <div className="t4-events-list-col">
                <div className="flex-between mb-2">
                  <h2 className="display-md" style={{ fontSize: '1.1rem' }}>
                    Prochains rendez-vous ({filteredEvents.length})
                  </h2>
                  <span className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                    Cliquez pour les détails
                  </span>
                </div>

                {filteredEvents.length === 0 ? (
                  <div className="card card-offwhite" style={{ padding: 24, textAlign: 'center' }}>
                    <Calendar size={24} className="text-accent-light" style={{ margin: '0 auto 8px' }} />
                    <div className="font-display" style={{ fontSize: '0.98rem', fontWeight: 700 }}>
                      Aucun événement dans cette catégorie
                    </div>
                    {filter !== 'all' && events.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFilter('all')}
                        className="btn btn-sm btn-dark mt-2"
                      >
                        Afficher tout
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="t4-event-list">
                    {filteredEvents.map((ev) => {
                      const d = parseEventDate(ev);
                      const { memberPrice, spotsLeft } = getPricing(ev);
                      const typeKey = getEventTypeKey(ev);
                      const meta = CATEGORY_META[typeKey];
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          className="t4-event-item"
                          style={{ borderLeft: `4px solid ${meta.dot}` }}
                          onClick={() => handleOpenModal(ev)}
                        >
                          <div className="t4-event-datebox">
                            <strong>{d ? String(d.getDate()).padStart(2, '0') : '--'}</strong>
                            <span>{d ? MONTHS_SHORT[d.getMonth()] : 'DATE'}</span>
                          </div>
                          <div className="t4-event-item__body">
                            <span
                              className="badge"
                              style={{
                                fontSize: '0.68rem',
                                padding: '2px 8px',
                                backgroundColor: meta.bg,
                                color: meta.color,
                              }}
                            >
                              {meta.label}
                            </span>
                            <div className="t4-event-item__title">{ev.title}</div>
                            <div className="t4-event-item__meta">
                              {formatEventTime(ev) ? `${formatEventTime(ev)} · ` : ''}
                              {ev.location || 'Montpellier'}
                              {spotsLeft !== undefined ? ` · ${spotsLeft} places` : ''}
                            </div>
                          </div>
                          <div className="t4-event-item__price">
                            <div className="font-mono text-accent-light" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                              {memberPrice === 0 ? 'Gratuit' : `${memberPrice} €`}
                            </div>
                            <ChevronRight size={16} className="text-muted-light" style={{ marginLeft: 'auto', marginTop: 2 }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            </>
          )}
        </div>
      </section>

      {/* Superposition Détails complets + Inscription / Billet QR */}
      {selectedEvent && (() => {
        const { memberPrice, nonMemberPrice, spotsLeft } = getPricing(selectedEvent);
        const typeKey = getEventTypeKey(selectedEvent);
        const meta = CATEGORY_META[typeKey];
        return createPortal(
          <div
            className={`modal-backdrop${closingModal ? ' is-closing' : ''}`}
            role="dialog"
            aria-modal="true"
            onClick={handleCloseModal}
          >
            <div
              className="modal-panel"
              style={{ maxWidth: 620, borderTop: `4px solid ${meta.dot}` }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex-between mb-2">
                <div className="flex-row" style={{ gap: 8 }}>
                  <span
                    className="badge"
                    style={{ backgroundColor: meta.bg, color: meta.color }}
                  >
                    {meta.label}
                  </span>
                  {spotsLeft !== undefined && (
                    <span className="badge badge-neutral-light font-mono">
                      <Users size={12} />
                      <span>{spotsLeft} places restantes</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light"
                  onClick={handleCloseModal}
                  aria-label="Fermer"
                >
                  <X size={15} />
                  <span>Fermer</span>
                </button>
              </div>

              {selectedEvent.image_url && (
                <img
                  src={selectedEvent.image_url}
                  alt={selectedEvent.title}
                  style={{
                    width: '100%',
                    height: 190,
                    objectFit: 'cover',
                    borderRadius: 12,
                    border: '1px solid var(--border-light)',
                    marginBottom: 14,
                  }}
                />
              )}

              <h2 className="display-md">{selectedEvent.title}</h2>
              <div className="flex-row text-muted-light mt-1" style={{ gap: 14, flexWrap: 'wrap', fontSize: '0.88rem' }}>
                <span className="flex-row" style={{ gap: 5 }}>
                  <Calendar size={14} />
                  <span className="font-mono">{selectedEvent.start_date || selectedEvent.date || selectedEvent.event_date}</span>
                </span>
                <span className="flex-row" style={{ gap: 5 }}>
                  <Clock size={14} />
                  <span className="font-mono">
                    {formatEventTime(selectedEvent) || 'Horaire à confirmer'}
                  </span>
                </span>
                <span className="flex-row" style={{ gap: 5 }}>
                  <MapPin size={14} />
                  <span>{selectedEvent.location}</span>
                </span>
              </div>

              {selectedEvent.description && (
                <p className="text-muted-light mt-2" style={{ fontSize: '0.92rem', lineHeight: 1.55 }}>
                  {selectedEvent.description}
                </p>
              )}

              {selectedEvent.event_type !== 'sortie' && selectedEvent.registration_mode === 'ticket' && (
                <div
                  className="grid grid-2 mt-3"
                  style={{
                    gap: 10,
                    padding: 12,
                    background: 'var(--bg-offwhite)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 10,
                  }}
                >
                  <div>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>
                      TARIF ADHÉRENT
                    </div>
                    <div className="font-mono text-accent-light" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                      {memberPrice === 0 ? 'Gratuit' : `${memberPrice} €`}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>
                      TARIF NON-ADHÉRENT
                    </div>
                    <div className="font-mono" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                      {nonMemberPrice === 0 ? 'Gratuit' : `${nonMemberPrice} €`}
                    </div>
                  </div>
                </div>
              )}

              {selectedEvent.event_type === 'sortie' ? (
                <div className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="alert alert-info">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Sortie réservée aux membres :</strong> cet affichage est purement
                      informatif. Les inscriptions (si activées) se font directement depuis votre Espace Membre.
                    </div>
                  </div>
                  <Link to="/espace-membre" className="btn btn-primary">
                    <span>Accéder à mon Espace Membre</span>
                  </Link>
                </div>
              ) : selectedEvent.registration_mode === 'none' ? (
                <div className="mt-3">
                  <div className="alert alert-info">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <span>
                      <strong>Entrée libre :</strong> aucune inscription n’est requise pour cet événement.
                    </span>
                  </div>
                </div>
              ) : demoPayment ? (
                <div className="mt-3">
                  <div className="alert alert-info mb-3">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <span>
                      Paiement requis ({(demoPayment.finalCents / 100).toFixed(2)} €) - Mode Stripe Démo actif.
                    </span>
                  </div>
                  {errorMsg && (
                    <div className="alert alert-danger mb-2">
                      <AlertCircle size={18} />
                      <span>{errorMsg}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleConfirmDemo}
                    disabled={confirmingDemo}
                    className="btn btn-primary btn-lg"
                    style={{ width: '100%' }}
                  >
                    {confirmingDemo ? 'Confirmation...' : 'Confirmer le paiement (Mode Démo)'}
                  </button>
                </div>
              ) : ticketResult ? (
                <div className="mt-3">
                  <div className="alert alert-success mb-3">
                    <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                    <span>Place réservée ! Votre billet QR Code est prêt ci-dessous.</span>
                  </div>
                  <div className="qr-box">
                    <QRCodeSVG value={ticketResult.qrPayload || ticketResult.code || ''} size={140} />
                    <div className="font-mono mt-2" style={{ fontWeight: 700 }}>
                      {ticketResult.code}
                    </div>
                    <div className="text-muted-light" style={{ fontSize: '0.85rem' }}>
                      {ticketResult.participantName} - {ticketResult.eventTitle}
                    </div>
                  </div>
                  <div className="mt-3 flex-between">
                    <Link to="/espace-membre" className="btn btn-primary btn-sm">
                      <span>Voir dans mon Espace Membre</span>
                    </Link>
                  </div>
                </div>
              ) : !isAuthenticated ? (
                <div className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="alert alert-info">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Compte requis :</strong> créez votre compte ou connectez-vous pour
                      réserver votre place à cet événement et obtenir votre billet QR.
                    </div>
                  </div>
                  <div className="flex-row" style={{ gap: 10, flexWrap: 'wrap' }}>
                    <Link to="/inscription" state={{ from: '/stages-et-evenements' }} className="btn btn-primary">
                      <span>Créer un compte</span>
                    </Link>
                    <Link to="/connexion" state={{ from: '/stages-et-evenements' }} className="btn btn-outline-light">
                      <span>Me connecter</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRegister} className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {errorMsg && (
                    <div className="alert alert-danger">
                      <AlertCircle size={18} style={{ flexShrink: 0 }} />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="grid grid-2" style={{ gap: 10 }}>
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
                  </div>

                  <div className="card card-offwhite" style={{ padding: 12 }}>
                    <span className="field-label" style={{ display: 'block', marginBottom: 6 }}>
                      Code promo (optionnel)
                    </span>
                    <div className="flex-row" style={{ gap: 8 }}>
                      <input
                        className="input font-mono"
                        style={{ flex: 1 }}
                        placeholder="Ex: STAGE10"
                        value={promoCode}
                        onChange={(e) => {
                          setPromoCode(e.target.value);
                          if (promoApplied) setPromoApplied(null);
                          if (promoError) setPromoError('');
                        }}
                      />
                      <button
                        type="button"
                        disabled={validatingPromo || !promoCode.trim()}
                        className="btn btn-sm btn-outline-light"
                        onClick={async () => {
                          const cleaned = promoCode.trim().toUpperCase();
                          if (!cleaned) return;
                          setValidatingPromo(true);
                          setPromoError('');
                          try {
                            const res = await api.post('/api/promos/validate', {
                              code: cleaned,
                              context: 'event',
                              event_id: selectedEvent.id,
                            });
                            setPromoApplied({ code: cleaned, ...res });
                          } catch (err) {
                            setPromoApplied(null);
                            setPromoError(err.message || 'Code promo invalide.');
                          } finally {
                            setValidatingPromo(false);
                          }
                        }}
                      >
                        {validatingPromo ? '...' : 'Appliquer'}
                      </button>
                    </div>
                    {promoError && (
                      <div style={{ color: 'var(--status-danger)', fontSize: '0.8rem', marginTop: 6 }}>
                        {promoError}
                      </div>
                    )}
                    {promoApplied && (
                      <div style={{ color: '#059669', fontSize: '0.82rem', marginTop: 6 }}>
                        Code <strong>{promoApplied.code}</strong> appliqué :{' '}
                        <strong>{(promoApplied.final_price_cents / 100).toFixed(2)} €</strong>{' '}
                        (remise -{(promoApplied.discount_cents / 100).toFixed(2)} €)
                      </div>
                    )}
                  </div>

                  <button type="submit" disabled={submitting} className="btn btn-primary btn-lg">
                    <Ticket size={16} />
                    <span>{submitting ? 'Validation...' : 'Réserver et générer mon billet QR'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>,
          document.body
        );
      })()}
      <StripeEmbeddedModal
        isOpen={Boolean(embeddedStripe)}
        clientSecret={embeddedStripe?.clientSecret}
        sessionId={embeddedStripe?.sessionId}
        title={embeddedStripe?.title}
        subtitle={embeddedStripe?.subtitle}
        onClose={() => setEmbeddedStripe(null)}
        onCompleted={async () => {
          const info = embeddedStripe;
          setEmbeddedStripe(null);
          if (info?.firstReg) {
            setTicketResult({
              code: info.firstReg.ticket_code,
              qrPayload: info.firstReg.qr_payload,
              eventTitle: info.eventTitle,
              participantName: info.firstReg.participant_name,
            });
          }
          try {
            const refreshed = await api.get('/api/events');
            const list = Array.isArray(refreshed) ? refreshed : refreshed?.events;
            if (Array.isArray(list)) setEvents(list);
          } catch {
            // ignore refresh failure
          }
        }}
      />
    </>
  );
}
