import { useState, useRef, useEffect } from 'react';
import {
  X,
  Hash,
  Megaphone,
  Users,
  Lock,
  Send,
  ChevronLeft,
  ShieldCheck,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const INITIAL_CHANNELS = [
  {
    id: 'annonces',
    category: 'generaux',
    name: 'Annonces Association',
    description: 'Informations officielles, sorties exceptionnelles et rappels saison.',
    audience: "Toute l'association",
    icon: 'megaphone',
    broadcastOnly: true,
    unread: 1,
  },
  {
    id: 'vie-du-club',
    category: 'generaux',
    name: 'Vie du club',
    description: 'Covoiturages, jams du dimanche et questions pratiques entre adhérents.',
    audience: 'Tous les adhérents',
    icon: 'hash',
    broadcastOnly: false,
    unread: 1,
  },
  {
    id: 'groupe-10-14',
    category: 'groupes',
    name: 'Groupe 10-14 ans',
    description: 'Infos séances jeunes, points de rendez-vous et matériel.',
    audience: 'Groupe 10-14 ans',
    icon: 'users',
    broadcastOnly: false,
    unread: 1,
  },
  {
    id: 'groupe-15-plus',
    category: 'groupes',
    name: 'Groupe +15 ans',
    description: 'Entraînements adultes & ados +15 ans, spots extérieurs et Palais U.',
    audience: 'Groupe +15 ans',
    icon: 'users',
    broadcastOnly: false,
    unread: 0,
  },
  {
    id: 'encadrants-bureau',
    category: 'groupes',
    name: 'Encadrants & Bureau',
    description: 'Coordination pédagogique, logistique matériel et validations.',
    audience: 'Staff & Bureau',
    icon: 'lock',
    staffOnly: true,
    broadcastOnly: false,
    unread: 0,
  },
  {
    id: 'dm-theo',
    category: 'dm',
    name: 'Théo (Président)',
    description: 'Message direct avec la présidence AMP.',
    audience: 'Message privé',
    icon: 'dm',
    broadcastOnly: false,
    unread: 0,
  },
  {
    id: 'dm-mehdi',
    category: 'dm',
    name: 'Mehdi (Coach)',
    description: 'Message direct avec le responsable pédagogique.',
    audience: 'Message privé',
    icon: 'dm',
    broadcastOnly: false,
    unread: 0,
  },
  {
    id: 'dm-floriane',
    category: 'dm',
    name: 'Floriane (Trésorerie)',
    description: 'Message direct pour cotisations, Pass Sport et justificatifs.',
    audience: 'Message privé',
    icon: 'dm',
    broadcastOnly: false,
    unread: 0,
  },
];

const INITIAL_MESSAGES = {
  annonces: [
    {
      id: 'm1',
      author: 'Théo C.',
      role: 'Admin',
      timestamp: 'Hier, 18:40',
      text: "Bienvenue sur la messagerie AMP ! Retrouvez ici toutes les annonces officielles de l'association, les changements de lieu en cas de pluie et les ouvertures de stages.",
    },
    {
      id: 'm2',
      author: 'Mehdi B.',
      role: 'Coach',
      timestamp: 'Aujourd’hui, 09:15',
      text: "Rappel pour ce samedi : la séance +15 ans aura lieu au Palais Universitaire des Sports (entrée côté parking). Pensez à prendre des chaussures propres dédiées à la salle.",
    },
  ],
  'vie-du-club': [
    {
      id: 'm3',
      author: 'Camille D.',
      role: 'Membre',
      timestamp: 'Hier, 19:22',
      text: "Quelqu'un part de Castelnau-le-Lez pour la session de samedi matin ? J'ai 2 places dans ma voiture.",
    },
    {
      id: 'm4',
      author: 'Lucas M.',
      role: 'Membre',
      timestamp: 'Aujourd’hui, 10:05',
      text: "Top ! Je suis intéressé si c'est toujours dispo, je peux te retrouver à l'arrêt Notre-Dame de Sablassou.",
    },
  ],
  'groupe-10-14': [
    {
      id: 'm5',
      author: 'Mehdi B.',
      role: 'Coach',
      timestamp: 'Mercredi, 17:10',
      text: "Bravo au groupe 10-14 ans pour la séance d'aujourd'hui sur les franchissements de précision ! Pensez à bien vous hydrater et à ramener une gourde samedi prochain.",
    },
  ],
  'groupe-15-plus': [
    {
      id: 'm6',
      author: 'Théo C.',
      role: 'Admin',
      timestamp: 'Mardi, 20:30',
      text: "Session libre dimanche après-midi à Antigone (Esplanade de l'Europe) à partir de 14h30 pour ceux qui veulent travailler les passes-murailles.",
    },
  ],
  'encadrants-bureau': [
    {
      id: 'm7',
      author: 'Floriane L.',
      role: 'Admin',
      timestamp: 'Lundi, 14:15',
      text: "Les nouveaux t-shirts AMP sont arrivés. On fait le point sur la distribution avant le cours de samedi matin.",
    },
  ],
  'dm-theo': [
    {
      id: 'm8',
      author: 'Théo C.',
      role: 'Admin',
      timestamp: 'Hier, 12:00',
      text: "Salut ! N'hésite pas à m'écrire ici si tu as une question sur l'association ou les événements à venir.",
    },
  ],
  'dm-mehdi': [
    {
      id: 'm9',
      author: 'Mehdi B.',
      role: 'Coach',
      timestamp: 'Lundi, 18:00',
      text: "Bonjour ! Disponible ici pour toute question sur les groupes de niveau ou le suivi d'entraînement.",
    },
  ],
  'dm-floriane': [
    {
      id: 'm10',
      author: 'Floriane L.',
      role: 'Admin',
      timestamp: 'Vendredi, 16:45',
      text: "Bonjour, écris-moi ici si tu as besoin d'une attestation d'adhésion ou d'infos sur le Pass'Sport.",
    },
  ],
};

const ROLE_BADGE_CLASS = {
  Admin: 'badge badge-accent-light',
  Coach: 'badge badge-warm',
  Membre: 'badge badge-neutral-light',
};

const TARGET_AUDIENCE_OPTIONS = [
  { value: 'active', label: 'Canal actif uniquement' },
  { value: 'annonces', label: "Toute l'association (# Annonces)" },
  { value: 'groupe-10-14', label: 'Groupe 10-14 ans' },
  { value: 'groupe-15-plus', label: 'Groupe +15 ans' },
  { value: 'member:Lucas Martin', label: 'Membre : Lucas Martin (10-14 ans)' },
  { value: 'member:Camille Durand', label: 'Membre : Camille Durand (+15 ans)' },
];

export default function ChatDrawer({ isOpen, onClose, onUnreadChange }) {
  const { user, isAuthenticated, isAdmin } = useAuth();
  const isStaff = isAdmin || user?.role === 'coach' || user?.role === 'admin';

  const [channels, setChannels] = useState(INITIAL_CHANNELS);
  const [activeChannelId, setActiveChannelId] = useState('annonces');
  const [messagesByChannel, setMessagesByChannel] = useState(INITIAL_MESSAGES);
  const [draft, setDraft] = useState('');
  const [targetAudience, setTargetAudience] = useState('active');
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const messagesEndRef = useRef(null);

  const visibleChannels = channels.filter((ch) => !ch.staffOnly || isStaff);
  const activeChannel =
    visibleChannels.find((ch) => ch.id === activeChannelId) || visibleChannels[0];
  const activeMessages = messagesByChannel[activeChannel?.id] || [];

  useEffect(() => {
    const totalUnread = channels
      .filter((ch) => !ch.staffOnly || isStaff)
      .reduce((sum, ch) => sum + (ch.unread || 0), 0);
    if (onUnreadChange) {
      onUnreadChange(totalUnread);
    }
  }, [channels, isStaff, onUnreadChange]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, activeChannelId, activeMessages.length]);

  if (!isOpen) return null;

  const handleSelectChannel = (channelId) => {
    setActiveChannelId(channelId);
    setMobileShowThread(true);
    setChannels((prev) =>
      prev.map((ch) => (ch.id === channelId ? { ...ch, unread: 0 } : ch))
    );
  };

  const canComposeInActive =
    !activeChannel?.broadcastOnly || isStaff;

  const handleSendMessage = (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!canComposeInActive && targetAudience === 'active') return;

    const authorName = isAuthenticated
      ? `${user?.firstName || 'Membre'} ${user?.lastName ? `${user.lastName[0]}.` : ''}`.trim()
      : 'Visiteur AMP';
    const authorRole = isAdmin ? 'Admin' : user?.role === 'coach' ? 'Coach' : 'Membre';

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    let destinationChannelId = activeChannel.id;
    let audienceNote = null;

    if (isStaff && targetAudience !== 'active') {
      if (targetAudience.startsWith('member:')) {
        const memberName = targetAudience.replace('member:', '');
        audienceNote = `Destinataire : ${memberName}`;
      } else {
        destinationChannelId = targetAudience;
      }
    }

    const newMsg = {
      id: `msg-${Date.now()}`,
      author: authorName,
      role: authorRole,
      timestamp: `À l’instant (${hh}:${mm})`,
      text: trimmed,
      audienceNote,
      isOwn: true,
    };

    setMessagesByChannel((prev) => ({
      ...prev,
      [destinationChannelId]: [...(prev[destinationChannelId] || []), newMsg],
    }));

    if (destinationChannelId !== activeChannel.id) {
      setActiveChannelId(destinationChannelId);
    }

    setDraft('');
    setTargetAudience('active');
  };

  const renderChannelIcon = (iconType) => {
    if (iconType === 'megaphone') return <Megaphone size={15} className="text-accent-light" />;
    if (iconType === 'users') return <Users size={15} className="text-accent-light" />;
    if (iconType === 'lock') return <Lock size={15} style={{ color: 'var(--warm-accent)' }} />;
    if (iconType === 'dm') {
      return (
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            backgroundColor: 'var(--status-success)',
            display: 'inline-block',
            flexShrink: 0,
          }}
        />
      );
    }
    return <Hash size={15} className="text-muted-light" />;
  };

  const generalChannels = visibleChannels.filter((c) => c.category === 'generaux');
  const groupChannels = visibleChannels.filter((c) => c.category === 'groupes');
  const dmChannels = visibleChannels.filter((c) => c.category === 'dm');

  return (
    <div
      className="chat-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Messagerie multi-canaux AMP"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`chat-modal${mobileShowThread ? ' has-mobile-chat' : ''}`}>
        {/* Left Channel List */}
        <aside className="chat-sidebar" aria-label="Liste des canaux">
          <div className="chat-sidebar__head">
            <div className="flex-row" style={{ gap: 8 }}>
              <MessageSquare size={18} className="text-accent-light" />
              <strong className="font-display" style={{ fontSize: '1rem', letterSpacing: '-0.01em' }}>
                Messagerie AMP
              </strong>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn btn-sm btn-outline-light"
              style={{ padding: '4px 8px' }}
              aria-label="Fermer la messagerie"
            >
              <X size={15} />
            </button>
          </div>

          <div className="chat-sidebar__list">
            <div>
              <div className="chat-group-label">Canaux généraux</div>
              {generalChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch.id)}
                  className={`chat-channel-btn${activeChannel?.id === ch.id ? ' is-active' : ''}`}
                >
                  <span className="chat-channel-btn__left">
                    {renderChannelIcon(ch.icon)}
                    <span className="chat-channel-btn__name">{ch.name}</span>
                  </span>
                  {ch.unread > 0 && <span className="chat-unread-pill">{ch.unread}</span>}
                </button>
              ))}
            </div>

            <div>
              <div className="chat-group-label">Canaux par groupe</div>
              {groupChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch.id)}
                  className={`chat-channel-btn${activeChannel?.id === ch.id ? ' is-active' : ''}`}
                >
                  <span className="chat-channel-btn__left">
                    {renderChannelIcon(ch.icon)}
                    <span className="chat-channel-btn__name">{ch.name}</span>
                  </span>
                  {ch.unread > 0 && <span className="chat-unread-pill">{ch.unread}</span>}
                </button>
              ))}
            </div>

            <div>
              <div className="chat-group-label">Messages directs</div>
              {dmChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch.id)}
                  className={`chat-channel-btn${activeChannel?.id === ch.id ? ' is-active' : ''}`}
                >
                  <span className="chat-channel-btn__left">
                    {renderChannelIcon(ch.icon)}
                    <span className="chat-channel-btn__name">{ch.name}</span>
                  </span>
                  {ch.unread > 0 && <span className="chat-unread-pill">{ch.unread}</span>}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Conversation Pane */}
        <section className="chat-main" aria-label="Conversation active">
          <div className="chat-main__head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <button
                type="button"
                className="btn btn-sm btn-outline-light chat-mobile-back"
                style={{ padding: '4px 8px' }}
                onClick={() => setMobileShowThread(false)}
                aria-label="Retour aux canaux"
              >
                <ChevronLeft size={16} />
              </button>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong className="font-display" style={{ fontSize: '1.05rem' }}>
                    {activeChannel?.category === 'dm' ? activeChannel.name : `# ${activeChannel?.name}`}
                  </strong>
                  <span className="badge badge-accent-light">{activeChannel?.audience}</span>
                </div>
                <div className="text-muted-light" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                  {activeChannel?.description}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="btn btn-sm btn-outline-light"
              aria-label="Fermer la fenêtre"
            >
              <X size={16} />
            </button>
          </div>

          <div className="chat-messages">
            {activeMessages.map((msg) => (
              <article
                key={msg.id}
                className={`chat-msg${msg.isOwn ? ' chat-msg--own' : ''}`}
              >
                <div className="chat-msg__meta">
                  <div className="chat-msg__author">
                    <span>{msg.author}</span>
                    <span className={ROLE_BADGE_CLASS[msg.role] || 'badge badge-neutral-light'}>
                      {msg.role}
                    </span>
                    {msg.audienceNote && (
                      <span className="badge badge-warm">{msg.audienceNote}</span>
                    )}
                  </div>
                  <span className="chat-msg__time">{msg.timestamp}</span>
                </div>
                <div className="chat-msg__body">{msg.text}</div>
              </article>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="chat-composer">
            {!canComposeInActive && !isStaff ? (
              <div className="alert alert-info" style={{ padding: '10px 14px', fontSize: '0.84rem' }}>
                <ShieldCheck size={17} className="text-accent-light" style={{ flexShrink: 0 }} />
                <span>
                  Canal en lecture seule pour les adhérents : seuls les administrateurs et coachs
                  peuvent publier des annonces officielles ici.
                </span>
              </div>
            ) : (
              <form onSubmit={handleSendMessage} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {isStaff && (
                  <div className="chat-composer__row">
                    <label
                      htmlFor="chat-audience-select"
                      className="font-mono text-muted-light"
                      style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', whiteSpace: 'nowrap' }}
                    >
                      Audience :
                    </label>
                    <select
                      id="chat-audience-select"
                      className="select"
                      value={targetAudience}
                      onChange={(e) => setTargetAudience(e.target.value)}
                      style={{ padding: '6px 10px', fontSize: '0.84rem', maxWidth: 320 }}
                    >
                      {TARGET_AUDIENCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="chat-composer__row">
                  <input
                    type="text"
                    className="input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Écrire dans ${activeChannel?.category === 'dm' ? activeChannel.name : `#${activeChannel?.name}`}...`}
                    style={{ padding: '10px 14px' }}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!draft.trim()}
                    aria-label="Envoyer le message"
                  >
                    <Send size={15} />
                    <span>Envoyer</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
