import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  ArrowLeft,
  LogOut,
  Shield,
  UserCheck,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  secretaire: 'Secrétaire',
  tresoriere: 'Trésorerie',
  encadrant: 'Encadrant',
  membre: 'Adhérent',
};

export default function AppShell({
  mode = 'member',
  tabs = [],
  activeTab,
  onTabChange,
  statusIndicator,
  children,
}) {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isMemberMode = mode === 'member';
  const workspaceBadge = isMemberMode ? 'ESPACE ADHÉRENT' : 'COCKPIT GESTION';
  const currentTabObj = tabs.find((t) => t.id === activeTab) || tabs[0];
  const currentTitle = currentTabObj?.label || workspaceBadge;

  const fullName =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.email ||
    'Utilisateur';
  const roleLabel = ROLE_LABELS[user?.role] || user?.role || 'Adhérent';

  async function handleLogout() {
    await logout();
    navigate('/', { replace: true });
  }

  function handleSelectTab(tabId) {
    if (onTabChange) onTabChange(tabId);
    setDrawerOpen(false);
  }

  const sidebarContent = (
    <div className="app-sidebar__inner">
      <div className="app-sidebar__brand">
        <Link to="/" className="app-sidebar__logo-link" onClick={() => setDrawerOpen(false)}>
          <img
            src="/assets/official/logo-amp.png"
            alt="AMP"
            className="app-sidebar__logo"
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
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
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
      </nav>

      <div className="app-sidebar__footer">
        <div className="app-sidebar__user">
          <div className="app-sidebar__user-name">{fullName}</div>
          <div className="app-sidebar__user-role">{roleLabel}</div>
        </div>

        <div className="app-sidebar__actions">
          {isMemberMode && isAdmin && (
            <Link
              to="/admin"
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
          {!isMemberMode && (
            <Link
              to="/espace-membre"
              className="app-sidebar__action-link app-sidebar__action-link--accent"
              onClick={() => setDrawerOpen(false)}
            >
              <span className="flex-row" style={{ gap: 8 }}>
                <UserCheck size={15} />
                <span>Espace Membre</span>
              </span>
              <ChevronRight size={14} />
            </Link>
          )}

          <Link
            to="/"
            className="app-sidebar__action-link"
            onClick={() => setDrawerOpen(false)}
          >
            <span className="flex-row" style={{ gap: 8 }}>
              <ArrowLeft size={15} />
              <span>Retour au site public</span>
            </span>
          </Link>

          <button
            type="button"
            className="app-sidebar__action-link app-sidebar__logout-btn"
            onClick={handleLogout}
          >
            <span className="flex-row" style={{ gap: 8 }}>
              <LogOut size={15} />
              <span>Déconnexion</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="app-shell">
      <aside className="app-sidebar app-sidebar--desktop">{sidebarContent}</aside>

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
            <div>
              <h1 className="app-topbar__title">{currentTitle}</h1>
            </div>
          </div>

          <div className="app-topbar__right">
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
          <div className="app-workspace__inner">{children}</div>
        </main>
      </div>
    </div>
  );
}
