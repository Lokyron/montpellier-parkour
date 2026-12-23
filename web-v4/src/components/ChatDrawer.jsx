import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeUrl } from '../lib/url';
import {
  X,
  Hash,
  Users,
  Calendar,
  Clock,
  Send,
  ChevronLeft,
  MessageSquare,
  Plus,
  Paperclip,
  BarChart2,
  Reply,
  FileText,
  Trash2,
  Check,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const STAFF_CHANNEL_CREATOR_ROLES = new Set(['administrateur', 'president', 'secretaire', 'encadrant']);

const ROLE_LABELS = {
  administrateur: 'Admin',
  president: 'Président',
  secretaire: 'Secrétaire',
  tresorier: 'Trésorier',
  encadrant: 'Encadrant',
  membre: 'Membre',
};

const ROLE_BADGE_CLASS = {
  administrateur: 'badge badge-accent-light',
  president: 'badge badge-accent-light',
  secretaire: 'badge badge-accent-light',
  tresorier: 'badge badge-accent-light',
  encadrant: 'badge badge-warm',
  membre: 'badge badge-neutral-light',
};

const POLL_DURATION_OPTIONS = [
  { value: '1', label: '1h' },
  { value: '24', label: '24h' },
  { value: '72', label: '72h' },
  { value: '168', label: '168h (7 jours)' },
  { value: '0', label: 'Illimitée' },
];

function formatChatDate(isoStr) {
  if (!isoStr) return '';
  const normalized = isoStr.includes('T') ? isoStr : `${isoStr.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} o`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} Ko`;
  return `${(num / (1024 * 1024)).toFixed(1)} Mo`;
}

const EMPTY_POLL_FORM = {
  question: '',
  options: ['', ''],
  duration_hours: '24',
  allow_multiple: false,
  allow_custom_options: false,
};

export default function ChatDrawer({ isOpen, onClose, onUnreadChange }) {
  const { user, isAuthenticated } = useAuth();
  const canCreateChannel = Boolean(user?.role && STAFF_CHANNEL_CREATOR_ROLES.has(user.role));

  const [channels, setChannels] = useState([]);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [mobileShowThread, setMobileShowThread] = useState(false);

  // Reply thread target (always targets top-level parent_message_id)
  const [replyingTo, setReplyingTo] = useState(null);

  // File attachments (up to 5)
  const [pendingFiles, setPendingFiles] = useState([]);
  const fileInputRef = useRef(null);

  // Poll builder in composer
  const [showPollBuilder, setShowPollBuilder] = useState(false);
  const [pollForm, setPollForm] = useState(EMPTY_POLL_FORM);

  // Custom option input per pollId
  const [customOptionDrafts, setCustomOptionDrafts] = useState({});

  // New channel creation form (staff)
  const [showNewChannelForm, setShowNewChannelForm] = useState(false);
  const [courseGroups, setCourseGroups] = useState([]);
  const [newChannelForm, setNewChannelForm] = useState({
    name: '',
    description: '',
    target_group_ids: [],
  });
  const [creatingChannel, setCreatingChannel] = useState(false);

  const messagesEndRef = useRef(null);

  const loadChannels = useCallback(async () => {
    if (!isAuthenticated) return;
    setChannelsLoading(true);
    try {
      const data = await api.get('/api/chat/channels');
      const list = Array.isArray(data?.channels) ? data.channels : [];
      setChannels(list);
      setActiveChannelId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch {
      // Keep existing state on transient error
    } finally {
      setChannelsLoading(false);
    }
  }, [isAuthenticated]);

  const loadMessages = useCallback(async (channelId) => {
    if (!channelId) {
      setMessages([]);
      return;
    }
    setMessagesLoading(true);
    setErrorMsg('');
    try {
      const data = await api.get(`/api/chat/channels/${channelId}/messages`);
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
      // Backend marks channel as read on GET messages
      setChannels((prev) =>
        prev.map((ch) => (ch.id === channelId ? { ...ch, unread_count: 0 } : ch))
      );
    } catch (err) {
      setErrorMsg(err?.message || 'Impossible de charger les messages.');
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  // Load channels when authenticated or when drawer opens
  useEffect(() => {
    if (isAuthenticated) {
      loadChannels();
    } else {
      setChannels([]);
      setMessages([]);
      setActiveChannelId(null);
    }
  }, [isAuthenticated, isOpen, loadChannels]);

  // Load messages when active channel changes while drawer is open
  useEffect(() => {
    if (isOpen && activeChannelId) {
      loadMessages(activeChannelId);
    }
  }, [isOpen, activeChannelId, loadMessages]);

  // Sync total unread count to parent
  useEffect(() => {
    const totalUnread = channels.reduce((sum, ch) => sum + Number(ch.unread_count || 0), 0);
    if (onUnreadChange) {
      onUnreadChange(totalUnread);
    }
  }, [channels, onUnreadChange]);

  // Load course groups when opening channel creation form
  useEffect(() => {
    if (!showNewChannelForm || courseGroups.length > 0) return;
    api
      .get('/api/public/overview')
      .then((data) => {
        setCourseGroups(Array.isArray(data?.course_groups) ? data.course_groups : []);
      })
      .catch(() => {});
  }, [showNewChannelForm, courseGroups.length]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, activeChannelId, messages.length]);

  if (!isOpen) return null;

  const activeChannel = channels.find((ch) => ch.id === activeChannelId) || channels[0] || null;

  const manualChannels = channels.filter((c) => c.kind === 'manual');
  const eventChannels = channels.filter((c) => c.kind === 'event');
  const sessionChannels = channels.filter((c) => c.kind === 'session');

  const handleSelectChannel = (channelId) => {
    setActiveChannelId(channelId);
    setMobileShowThread(true);
    setReplyingTo(null);
    setErrorMsg('');
  };

  const handleFilesSelected = (e) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    setPendingFiles((prev) => {
      const combined = [...prev, ...picked].slice(0, 5);
      return combined;
    });
    e.target.value = '';
  };

  const handleRemovePendingFile = (index) => {
    setPendingFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCreateChannel = async (e) => {
    e.preventDefault();
    const name = newChannelForm.name.trim();
    if (!name) return;
    setCreatingChannel(true);
    setErrorMsg('');
    try {
      const data = await api.post('/api/chat/channels', {
        name,
        description: newChannelForm.description.trim() || null,
        target_group_ids: newChannelForm.target_group_ids,
      });
      const created = data?.channel;
      if (created) {
        setChannels((prev) => [created, ...prev]);
        setActiveChannelId(created.id);
        setMobileShowThread(true);
      }
      setNewChannelForm({ name: '', description: '', target_group_ids: [] });
      setShowNewChannelForm(false);
    } catch (err) {
      setErrorMsg(err?.message || 'Erreur lors de la création du canal.');
    } finally {
      setCreatingChannel(false);
    }
  };

  const toggleNewChannelGroup = (groupId) => {
    setNewChannelForm((prev) => {
      const exists = prev.target_group_ids.includes(groupId);
      return {
        ...prev,
        target_group_ids: exists
          ? prev.target_group_ids.filter((id) => id !== groupId)
          : [...prev.target_group_ids, groupId],
      };
    });
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!activeChannel || sending) return;

    const trimmed = draft.trim();
    const hasPoll = showPollBuilder && pollForm.question.trim().length > 0;
    if (!trimmed && pendingFiles.length === 0 && !hasPoll) return;

    setSending(true);
    setErrorMsg('');
    try {
      const formData = new FormData();
      formData.append('content', trimmed);
      if (replyingTo?.id) {
        formData.append('parent_message_id', String(replyingTo.id));
      }
      if (hasPoll) {
        const cleanOptions = pollForm.options.map((o) => o.trim()).filter(Boolean);
        formData.append(
          'poll',
          JSON.stringify({
            question: pollForm.question.trim(),
            options: cleanOptions,
            duration_hours: Number(pollForm.duration_hours || 0),
            allow_multiple: pollForm.allow_multiple,
            allow_custom_options: pollForm.allow_custom_options,
          })
        );
      }
      for (const file of pendingFiles) {
        formData.append('files', file);
      }

      const data = await api.upload(`/api/chat/channels/${activeChannel.id}/messages`, formData);
      const createdMsg = data?.message;
      if (createdMsg) {
        if (createdMsg.parent_message_id) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === createdMsg.parent_message_id
                ? { ...m, replies: [...(m.replies || []), createdMsg] }
                : m
            )
          );
        } else {
          setMessages((prev) => [...prev, { ...createdMsg, replies: createdMsg.replies || [] }]);
        }
      }

      setDraft('');
      setPendingFiles([]);
      setReplyingTo(null);
      setShowPollBuilder(false);
      setPollForm(EMPTY_POLL_FORM);
    } catch (err) {
      setErrorMsg(err?.message || "Impossible d'envoyer le message.");
    } finally {
      setSending(false);
    }
  };

  const updatePollInMessages = (updatedPoll) => {
    if (!updatedPoll) return;
    setMessages((prev) =>
      prev.map((m) => ({
        ...m,
        poll: m.poll?.id === updatedPoll.id ? updatedPoll : m.poll,
        replies: (m.replies || []).map((r) => ({
          ...r,
          poll: r.poll?.id === updatedPoll.id ? updatedPoll : r.poll,
        })),
      }))
    );
  };

  const handleVotePoll = async (pollId, optionId) => {
    try {
      const data = await api.post(`/api/chat/polls/${pollId}/vote`, { option_id: optionId });
      if (data?.poll) updatePollInMessages(data.poll);
    } catch (err) {
      setErrorMsg(err?.message || 'Erreur lors du vote.');
    }
  };

  const handleAddPollOption = async (e, pollId) => {
    e.preventDefault();
    const label = (customOptionDrafts[pollId] || '').trim();
    if (!label) return;
    try {
      const data = await api.post(`/api/chat/polls/${pollId}/options`, { label });
      if (data?.poll) updatePollInMessages(data.poll);
      setCustomOptionDrafts((prev) => ({ ...prev, [pollId]: '' }));
    } catch (err) {
      setErrorMsg(err?.message || "Impossible d'ajouter cette option.");
    }
  };

  const renderChannelIcon = (kind) => {
    if (kind === 'event') return <Calendar size={15} className="text-accent-light" />;
    if (kind === 'session') return <Clock size={15} style={{ color: 'var(--warm-accent)' }} />;
    return <Hash size={15} className="text-accent-light" />;
  };

  const renderPoll = (poll) => {
    if (!poll) return null;
    const totalVotes = Number(poll.total_votes || 0);

    return (
      <div className="chat-poll">
        <div className="chat-poll__head">
          <strong className="chat-poll__question">{poll.question}</strong>
          <div className="chat-poll__meta">
            {poll.allow_multiple && <span className="badge badge-neutral-light">Choix multiple</span>}
            {poll.is_closed ? (
              <span className="badge badge-warm">Clôturé</span>
            ) : poll.closes_at ? (
              <span className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>
                Fin : {formatChatDate(poll.closes_at)}
              </span>
            ) : (
              <span className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>
                Ouvert
              </span>
            )}
          </div>
        </div>

        <div className="chat-poll__options">
          {(poll.options || []).map((opt) => {
            const pct = totalVotes > 0 ? Math.round((opt.votes_count / totalVotes) * 100) : 0;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={poll.is_closed}
                onClick={() => handleVotePoll(poll.id, opt.id)}
                className={`chat-poll-option${opt.user_voted ? ' is-voted' : ''}`}
              >
                <span className="chat-poll-option__bar" style={{ width: `${pct}%` }} />
                <span className="chat-poll-option__content">
                  <span className="chat-poll-option__label">
                    {opt.user_voted && <Check size={13} />}
                    <span>{opt.label}</span>
                  </span>
                  <span className="chat-poll-option__stats font-mono">
                    {opt.votes_count} ({pct}%)
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="chat-poll__footer font-mono text-muted-light">
          {totalVotes} vote{totalVotes > 1 ? 's' : ''} au total
        </div>

        {poll.allow_custom_options && !poll.is_closed && (
          <form onSubmit={(e) => handleAddPollOption(e, poll.id)} className="chat-poll__add">
            <input
              type="text"
              className="input"
              placeholder="+ Ajouter une option..."
              value={customOptionDrafts[poll.id] || ''}
              onChange={(e) =>
                setCustomOptionDrafts((prev) => ({ ...prev, [poll.id]: e.target.value }))
              }
            />
            <button
              type="submit"
              className="btn btn-sm btn-outline-light"
              disabled={!(customOptionDrafts[poll.id] || '').trim()}
            >
              Ajouter
            </button>
          </form>
        )}
      </div>
    );
  };

  const renderAttachments = (attachments) => {
    if (!Array.isArray(attachments) || attachments.length === 0) return null;
    return (
      <div className="chat-attachments">
        {attachments.map((att) => {
          const mime = att.mime_type || '';
          const safeAttUrl = sanitizeUrl(att.url);
          if (!safeAttUrl) return null;
          if (mime.startsWith('image/')) {
            return (
              <a
                key={att.id}
                href={safeAttUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="chat-attachment-media"
              >
                <img
                  src={safeAttUrl}
                  alt={att.original_name}
                  className="chat-attachment-img"
                  loading="lazy"
                />
              </a>
            );
          }
          if (mime.startsWith('video/')) {
            return (
              <div key={att.id} className="chat-attachment-media">
                <video src={safeAttUrl} controls className="chat-attachment-video" preload="metadata" />
              </div>
            );
          }
          return (
            <a
              key={att.id}
              href={safeAttUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="chat-attachment-file"
            >
              <FileText size={15} className="text-accent-light" />
              <span className="chat-attachment-file__name">{att.original_name}</span>
              <span className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                {formatBytes(att.size_bytes)}
              </span>
            </a>
          );
        })}
      </div>
    );
  };

  const renderMessageCard = (msg, { isReply = false, threadParent = null } = {}) => {
    const isOwn = Boolean(user?.id && msg.user_id === user.id);
    const roleLabel = ROLE_LABELS[msg.author_role] || 'Membre';
    const roleClass = ROLE_BADGE_CLASS[msg.author_role] || 'badge badge-neutral-light';
    const replyTarget = threadParent || msg;

    return (
      <article
        key={msg.id}
        className={`chat-msg${isOwn ? ' chat-msg--own' : ''}${isReply ? ' chat-reply' : ''}`}
      >
        <div className="chat-msg__meta">
          <div className="chat-msg__author">
            <span>{msg.author_name}</span>
            <span className={roleClass}>{roleLabel}</span>
          </div>
          <div className="chat-msg__actions">
            <span className="chat-msg__time">{formatChatDate(msg.created_at)}</span>
            <button
              type="button"
              className="chat-reply-btn"
              onClick={() =>
                setReplyingTo({
                  id: replyTarget.id,
                  author_name: msg.author_name,
                })
              }
              title="Répondre dans le fil"
            >
              <Reply size={13} />
              <span>Répondre</span>
            </button>
          </div>
        </div>

        {msg.content && <div className="chat-msg__body">{msg.content}</div>}
        {renderAttachments(msg.attachments)}
        {renderPoll(msg.poll)}
      </article>
    );
  };

  const canSubmitMessage =
    Boolean(activeChannel) &&
    !sending &&
    (draft.trim().length > 0 ||
      pendingFiles.length > 0 ||
      (showPollBuilder && pollForm.question.trim().length > 0));

  return createPortal(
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
            {/* Section 1: Canaux de groupes (manual) */}
            <div>
              <div className="chat-group-header">
                <span className="chat-group-label" style={{ padding: 0 }}>
                  Canaux de groupes
                </span>
                {canCreateChannel && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light chat-new-channel-btn"
                    onClick={() => setShowNewChannelForm((v) => !v)}
                  >
                    <Plus size={13} />
                    <span>Nouveau canal</span>
                  </button>
                )}
              </div>

              {showNewChannelForm && canCreateChannel && (
                <form onSubmit={handleCreateChannel} className="chat-new-channel-form">
                  <input
                    type="text"
                    className="input"
                    required
                    placeholder="Nom du canal"
                    value={newChannelForm.name}
                    onChange={(e) =>
                      setNewChannelForm((p) => ({ ...p, name: e.target.value }))
                    }
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Description (optionnel)"
                    value={newChannelForm.description}
                    onChange={(e) =>
                      setNewChannelForm((p) => ({ ...p, description: e.target.value }))
                    }
                  />
                  {courseGroups.length > 0 && (
                    <div className="chat-new-channel-groups">
                      <span className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>
                        Groupes autorisés (vide = tous) :
                      </span>
                      {courseGroups.map((g) => (
                        <label key={g.id} className="chat-checkbox-row">
                          <input
                            type="checkbox"
                            checked={newChannelForm.target_group_ids.includes(g.id)}
                            onChange={() => toggleNewChannelGroup(g.id)}
                          />
                          <span>{g.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="flex-row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => setShowNewChannelForm(false)}
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="btn btn-sm btn-primary"
                      disabled={creatingChannel || !newChannelForm.name.trim()}
                    >
                      {creatingChannel ? 'Création...' : 'Créer'}
                    </button>
                  </div>
                </form>
              )}

              {channelsLoading && manualChannels.length === 0 ? (
                <div className="text-muted-light" style={{ fontSize: '0.82rem', padding: '6px 10px' }}>
                  Chargement des canaux...
                </div>
              ) : manualChannels.length === 0 ? (
                <div className="text-muted-light" style={{ fontSize: '0.82rem', padding: '6px 10px' }}>
                  Aucun canal disponible.
                </div>
              ) : (
                manualChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChannel(ch.id)}
                    className={`chat-channel-btn${activeChannel?.id === ch.id ? ' is-active' : ''}`}
                  >
                    <span className="chat-channel-btn__left">
                      {renderChannelIcon(ch.kind)}
                      <span className="chat-channel-btn__info">
                        <span className="chat-channel-btn__name">{ch.name}</span>
                        {Array.isArray(ch.group_names) && ch.group_names.length > 0 && (
                          <span className="chat-channel-btn__badges">
                            {ch.group_names.map((gName) => (
                              <span key={gName} className="chat-group-badge">
                                {gName}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    </span>
                    {ch.unread_count > 0 && (
                      <span className="chat-unread-pill">{ch.unread_count}</span>
                    )}
                  </button>
                ))
              )}
            </div>

            {/* Section 2: Événements (only if any exist) */}
            {eventChannels.length > 0 && (
              <div>
                <div className="chat-group-label">Événements</div>
                {eventChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChannel(ch.id)}
                    className={`chat-channel-btn${activeChannel?.id === ch.id ? ' is-active' : ''}`}
                  >
                    <span className="chat-channel-btn__left">
                      {renderChannelIcon(ch.kind)}
                      <span className="chat-channel-btn__name">{ch.name}</span>
                    </span>
                    {ch.unread_count > 0 && (
                      <span className="chat-unread-pill">{ch.unread_count}</span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Section 3: Séances de cours (only if any exist) */}
            {sessionChannels.length > 0 && (
              <div>
                <div className="chat-group-label">Séances de cours</div>
                {sessionChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChannel(ch.id)}
                    className={`chat-channel-btn${activeChannel?.id === ch.id ? ' is-active' : ''}`}
                  >
                    <span className="chat-channel-btn__left">
                      {renderChannelIcon(ch.kind)}
                      <span className="chat-channel-btn__name">{ch.name}</span>
                    </span>
                    {ch.unread_count > 0 && (
                      <span className="chat-unread-pill">{ch.unread_count}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Right Conversation Pane */}
        <section className="chat-main" aria-label="Conversation active">
          <div className="chat-main__head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <button
                type="button"
                className="btn btn-sm btn-outline-light chat-mobile-back"
                onClick={() => setMobileShowThread(false)}
                aria-label="Retour aux canaux"
              >
                <ChevronLeft size={16} />
                <span>Canaux</span>
              </button>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong className="font-display" style={{ fontSize: '1.05rem' }}>
                    {activeChannel ? `# ${activeChannel.name}` : 'Messagerie AMP'}
                  </strong>
                  {activeChannel?.group_names?.length > 0 ? (
                    activeChannel.group_names.map((gName) => (
                      <span key={gName} className="badge badge-accent-light">
                        {gName}
                      </span>
                    ))
                  ) : activeChannel ? (
                    <span className="badge badge-accent-light">
                      {activeChannel.kind === 'event'
                        ? 'Événement'
                        : activeChannel.kind === 'session'
                          ? 'Séance'
                          : 'Tous les membres'}
                    </span>
                  ) : null}
                </div>
                {activeChannel?.description && (
                  <div className="text-muted-light" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                    {activeChannel.description}
                  </div>
                )}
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
            {errorMsg && (
              <div className="alert alert-danger" style={{ padding: '8px 12px', fontSize: '0.84rem' }}>
                {errorMsg}
              </div>
            )}

            {messagesLoading ? (
              <div className="text-muted-light" style={{ fontSize: '0.88rem', padding: 12 }}>
                Chargement de la conversation...
              </div>
            ) : !activeChannel ? (
              <div className="text-muted-light" style={{ fontSize: '0.88rem', padding: 12 }}>
                Sélectionnez un canal pour afficher les messages.
              </div>
            ) : messages.length === 0 ? (
              <div className="text-muted-light" style={{ fontSize: '0.88rem', padding: 12 }}>
                Aucun message dans ce canal pour le moment. Lancez la discussion !
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="chat-thread">
                  {renderMessageCard(msg)}
                  {Array.isArray(msg.replies) && msg.replies.length > 0 && (
                    <div className="chat-thread-replies">
                      {msg.replies.map((reply) =>
                        renderMessageCard(reply, { isReply: true, threadParent: msg })
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="chat-composer">
            {replyingTo && (
              <div className="chat-reply-banner">
                <span>
                  Réponse à <strong>{replyingTo.author_name}</strong>
                </span>
                <button
                  type="button"
                  className="chat-reply-banner__close"
                  onClick={() => setReplyingTo(null)}
                  aria-label="Annuler la réponse"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {pendingFiles.length > 0 && (
              <div className="chat-pending-files">
                {pendingFiles.map((file, idx) => (
                  <span key={`${file.name}-${idx}`} className="chat-pending-file">
                    <Paperclip size={12} />
                    <span className="chat-pending-file__name">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemovePendingFile(idx)}
                      aria-label={`Retirer ${file.name}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {showPollBuilder && (
              <div className="chat-poll-builder">
                <div className="chat-poll-builder__head">
                  <strong style={{ fontSize: '0.84rem' }}>Joindre un sondage</strong>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light"
                    style={{ padding: '2px 6px' }}
                    onClick={() => {
                      setShowPollBuilder(false);
                      setPollForm(EMPTY_POLL_FORM);
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>

                <input
                  type="text"
                  className="input"
                  placeholder="Question du sondage..."
                  value={pollForm.question}
                  onChange={(e) => setPollForm((p) => ({ ...p, question: e.target.value }))}
                />

                <div className="chat-poll-builder__options">
                  {pollForm.options.map((opt, idx) => (
                    <div key={idx} className="chat-poll-builder__opt-row">
                      <input
                        type="text"
                        className="input"
                        placeholder={`Option ${idx + 1}`}
                        value={opt}
                        onChange={(e) => {
                          const next = [...pollForm.options];
                          next[idx] = e.target.value;
                          setPollForm((p) => ({ ...p, options: next }));
                        }}
                      />
                      {pollForm.options.length > 2 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          onClick={() =>
                            setPollForm((p) => ({
                              ...p,
                              options: p.options.filter((_, i) => i !== idx),
                            }))
                          }
                          aria-label="Supprimer l'option"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() =>
                      setPollForm((p) => ({ ...p, options: [...p.options, ''] }))
                    }
                  >
                    <Plus size={13} />
                    <span>Ajouter une option</span>
                  </button>
                </div>

                <div className="chat-poll-builder__settings">
                  <label className="chat-poll-builder__duration">
                    <span className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      Durée :
                    </span>
                    <select
                      className="select"
                      value={pollForm.duration_hours}
                      onChange={(e) =>
                        setPollForm((p) => ({ ...p, duration_hours: e.target.value }))
                      }
                      style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                    >
                      {POLL_DURATION_OPTIONS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="chat-checkbox-row">
                    <input
                      type="checkbox"
                      checked={pollForm.allow_multiple}
                      onChange={(e) =>
                        setPollForm((p) => ({ ...p, allow_multiple: e.target.checked }))
                      }
                    />
                    <span>Choix multiple</span>
                  </label>

                  <label className="chat-checkbox-row">
                    <input
                      type="checkbox"
                      checked={pollForm.allow_custom_options}
                      onChange={(e) =>
                        setPollForm((p) => ({ ...p, allow_custom_options: e.target.checked }))
                      }
                    />
                    <span>Autoriser les membres à ajouter des options</span>
                  </label>
                </div>
              </div>
            )}

            <form onSubmit={handleSendMessage} className="chat-composer__row">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={handleFilesSelected}
              />
              <button
                type="button"
                className="btn btn-outline-light"
                style={{ padding: '8px 10px' }}
                onClick={() => fileInputRef.current?.click()}
                disabled={!activeChannel || pendingFiles.length >= 5}
                title="Joindre des fichiers (5 max)"
                aria-label="Joindre des fichiers"
              >
                <Paperclip size={16} />
              </button>
              <button
                type="button"
                className={`btn ${showPollBuilder ? 'btn-dark' : 'btn-outline-light'}`}
                style={{ padding: '8px 10px' }}
                onClick={() => setShowPollBuilder((v) => !v)}
                disabled={!activeChannel}
                title="Joindre un sondage"
                aria-label="Sondage"
              >
                <BarChart2 size={16} />
                <span className="chat-composer__tool-label">Sondage</span>
              </button>
              <input
                type="text"
                className="input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={!activeChannel}
                placeholder={
                  activeChannel
                    ? `Écrire dans #${activeChannel.name}...`
                    : 'Sélectionnez un canal...'
                }
                style={{ padding: '10px 14px' }}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!canSubmitMessage}
                aria-label="Envoyer le message"
              >
                <Send size={15} />
                <span>{sending ? 'Envoi...' : 'Envoyer'}</span>
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>,
    document.body
  );
}
