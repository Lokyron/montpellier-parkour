import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  ArrowLeft,
  LogOut,
  Shield,
  ChevronRight,
  MessageSquare,
  Settings,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ChatDrawer from './ChatDrawer';

const ROLE_LABELS = {
  administrateur: 'Administrateur',
  president: 'Président',
  secretaire: 'Secrétaire',
  tresorier: 'Trésorier',
  encadrant: 'Encadrant',
  membre: 'Adhérent',
};

function getInitials(firstName, lastName, email) {
  const f = (firstName || '').trim();
  const l = (lastName || '').trim();
  if (f && l) return `${f[0]}${l[0]}`.toUpperCase();
  if (f) return f.slice(0, 2).toUpperCase();
  if (email) return email.slice(0, 2).toUpperCase();
  return 'MP';
}

export default function AppShell({
  mode = 'member',
  tabs = [],
  activeTab,
  onTabChange,
  onUserClick,
  userCardActive = false,
  activeTabTitle,
  statusIndicator,
  children,
}) {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const hoverTimerRef = useRef(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);

  const isMemberMode = mode === 'member';
  const workspaceBadge = isMemberMode ? 'ESPACE ADHÉRENT' : 'COCKPIT GESTION';
  const currentTabObj = tabs.find((t) => t.id === activeTab) || tabs[0];
  const currentTitle = currentTabObj?.label || workspaceBadge;

  const fullName =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.email ||
    'Utilisateur';
  const initials = getInitials(user?.firstName, user?.lastName, user?.email);
  const roleLabel = ROLE_LABELS[user?.role] || user?.role || 'Adhérent';

  const groupedTabs = useMemo(() => {
    const groups = [];
    const map = new Map();
    for (const tab of tabs) {
      const key = tab.group || '__ungrouped__';
      if (!map.has(key)) {
        const entry = { label: tab.group || null, items: [] };
        map.set(key, entry);
        groups.push(entry);
      }
      map.get(key).items.push(tab);
    }
    return groups;
  }, [tabs]);

  async function handleLogout() {
    await logout();
    navigate('/', { replace: true });
  }

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const handleSidebarEnter = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setSidebarExpanded(true);
    }, 160);
  };

  const handleSidebarLeave = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setSidebarExpanded(false);
  };

  function handleSelectTab(tabId) {
    if (onTabChange) onTabChange(tabId);
    setDrawerOpen(false);
  }

  const sidebarContent = (
    <div className="app-sidebar__inner">
      <div className="app-sidebar__brand">
        <Link to="/" className="app-sidebar__logo-link" onClick={() => setDrawerOpen(false)}>
          <img
            src="/assets/official/drive/visuel-ventre-blanc.webp"
            alt="AMP"
            className="app-sidebar__logo"
            style={{ width: 42, height: 36, objectFit: 'contain' }}
          />
          <div className="app-sidebar__brand-text">
            <span className="app-sidebar__brand-name">Montpellier Parkour</span>
            <span className="app-sidebar__workspace-badge">{workspaceBadge}</span>
          </div>
        </Link>
        <button
          type="button"
          className="app-sidebar__close-btn"
          onClick={() => setDrawerOpen(false)}
          aria-label="Fermer le menu"
        >
          <X size={18} />
        </button>
      </div>

      <nav className="app-sidebar__nav" aria-label="Navigation espace connecté">
        {groupedTabs.map((group, idx) => (
          <div key={group.label || `group-${idx}`} className="app-sidebar__group">
            {group.label && (
              <div className="app-sidebar__group-label">{group.label}</div>
            )}
            {group.items.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.label}
                  className={`app-sidebar__tab ${isActive ? 'is-active' : ''}`}
                  onClick={() => handleSelectTab(tab.id)}
                >
                  <span className="app-sidebar__tab-left">
                    {Icon && <Icon size={17} />}
                    <span>{tab.label}</span>
                  </span>
                  {tab.badge !== undefined && tab.badge !== null && tab.badge !== 0 && (
                    <span className="app-sidebar__tab-badge">{tab.badge}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="app-sidebar__footer">
        <div className="app-sidebar__actions">
          {isMemberMode && isAdmin && (
            <Link
              to="/admin"
              title="Cockpit Admin"
              className="app-sidebar__action-link app-sidebar__action-link--accent"
              onClick={() => setDrawerOpen(false)}
            >
              <span className="flex-row" style={{ gap: 8 }}>
                <Shield size={15} />
                <span>Cockpit Admin</span>
              </span>
              <ChevronRight size={14} />
            </Link>
          )}

          <Link
            to="/"
            title="Retour au site"
            className="app-sidebar__action-link"
            onClick={() => setDrawerOpen(false)}
          >
            <span className="flex-row" style={{ gap: 8 }}>
              <ArrowLeft size={15} />
              <span>Retour au site</span>
            </span>
          </Link>
        </div>

        <div className={`app-sidebar__user-card${userCardActive ? ' is-active' : ''}`}>
          <button
            type="button"
            className="app-sidebar__user-trigger"
            onClick={() => {
              onUserClick?.();
              setDrawerOpen(false);
            }}
            title="Mon compte & paramètres personnels"
          >
            <div className="app-sidebar__avatar" aria-hidden="true">
              {user?.avatar_url && !avatarFailed ? (
                <img
                  src={user.avatar_url}
                  alt={fullName}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                initials
              )}
            </div>
            <div className="app-sidebar__user-meta">
              <div className="app-sidebar__user-name" title={fullName}>
                {fullName}
              </div>
              <div className="app-sidebar__user-role">{roleLabel}</div>
            </div>
            <Settings size={14} className="app-sidebar__user-cog" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="app-sidebar__logout-icon-btn"
            onClick={handleLogout}
            title="Déconnexion"
            aria-label="Déconnexion"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="app-shell">
      <aside
        className={`app-sidebar app-sidebar--desktop${sidebarExpanded ? ' is-expanded' : ''}`}
        onMouseEnter={handleSidebarEnter}
        onMouseLeave={handleSidebarLeave}
      >
        {sidebarContent}
      </aside>

      {drawerOpen && (
        <div
          className="app-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          role="presentation"
        >
          <aside
            className="app-sidebar app-sidebar--mobile"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="app-main-wrap">
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button
              type="button"
              className="app-topbar__menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={20} />
            </button>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h1 className="app-topbar__title">{activeTabTitle || currentTitle}</h1>
            </div>
          </div>

          <div className="app-topbar__right">
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="chat-nav-btn app-topbar__chat-btn"
              aria-label={`Ouvrir la messagerie (${chatUnread} non lus)`}
            >
              <MessageSquare size={15} className="text-accent-light" />
              <span className="app-topbar__chat-label">Messages</span>
              {chatUnread > 0 && <span className="cart-badge chat-badge">{chatUnread}</span>}
            </button>
            {statusIndicator ? (
              statusIndicator
            ) : (
              <span className="app-topbar__status-pill">
                <span className="app-topbar__status-dot" />
                <span>{workspaceBadge}</span>
              </span>
            )}
          </div>
        </header>

        <main className="app-workspace">
          <div key={activeTab} className="app-workspace__inner t4-page-enter">{children}</div>
        </main>
      </div>

      <ChatDrawer
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        onUnreadChange={setChatUnread}
      />
    </div>
  );
}
