import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  User,
  Shield,
  LogOut,
  LogIn,
  Instagram,
  Youtube,
  Mail,
  MapPin,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  UserCheck,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api } from '../lib/api';
import ChatDrawer from './ChatDrawer';

const NAV_ITEMS = [
  { to: '/association', label: 'Association' },
  { to: '/cours', label: 'Cours' },
  { to: '/adhesion', label: 'Adhésions' },
  { to: '/stages', label: 'Stages & Événements' },
  { to: '/boutique', label: 'Boutique' },
  { to: '/contact', label: 'Contact' },
];

function formatEur(cents) {
  const value = (Number(cents) || 0) / 100;
  return Number.isInteger(value) ? `${value} €` : `${value.toFixed(2)} €`;
}

export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(3);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutSuccess, setCheckoutSuccess] = useState('');
  const [failedCartImages, setFailedCartImages] = useState({});

  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const {
    items,
    shopItems,
    membershipItems,
    itemCount,
    totalCents,
    isDrawerOpen,
    openDrawer,
    closeDrawer,
    updateShopQuantity,
    removeShopItem,
    removeMembershipItem,
    clearShopItems,
  } = useCart();

  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/');
  };

  const handleOpenCart = () => {
    setCheckoutError('');
    setCheckoutSuccess('');
    setMobileOpen(false);
    openDrawer();
  };

  const handleCheckoutAll = async () => {
    if (items.length === 0) return;

    if (!isAuthenticated) {
      setCheckoutError('Connectez-vous à votre compte AMP pour valider et régler votre panier.');
      return;
    }

    setCheckingOut(true);
    setCheckoutError('');
    setCheckoutSuccess('');

    const completedLabels = [];

    try {
      // 1. Process shop items if present
      if (shopItems.length > 0) {
        const shopRes = await api.post('/api/shop/checkout', {
          items: shopItems.map((i) => ({
            variant_id: i.variantId,
            quantity: i.quantity,
          })),
        });

        if (shopRes?.sessionId?.startsWith('cs_demo_')) {
          await api.post('/api/payments/demo-confirm', {
            session_id: shopRes.sessionId,
            type: 'order',
            entity_id: shopRes.order?.id,
          });
          clearShopItems();
          completedLabels.push(`Commande boutique #${shopRes.order?.id || 'AMP'}`);
        } else if (shopRes?.checkoutUrl) {
          clearShopItems();
          window.location.href = shopRes.checkoutUrl;
          return;
        } else {
          clearShopItems();
          completedLabels.push(`Commande boutique #${shopRes?.order?.id || 'AMP'}`);
        }
      }

      // 2. Process membership items if present
      for (const m of membershipItems) {
        const mRes = await api.post(`/api/memberships/${m.membershipId}/checkout`);

        if (mRes?.mode === 'free' || mRes?.activated) {
          removeMembershipItem(m.membershipId);
          completedLabels.push(`Adhésion ${m.groupName}`);
        } else if (mRes?.sessionId?.startsWith('cs_demo_')) {
          await api.post('/api/payments/demo-confirm', {
            session_id: mRes.sessionId,
            type: 'membership',
            entity_id: m.membershipId,
          });
          removeMembershipItem(m.membershipId);
          completedLabels.push(`Adhésion ${m.groupName}`);
        } else if (mRes?.checkoutUrl) {
          removeMembershipItem(m.membershipId);
          window.location.href = mRes.checkoutUrl;
          return;
        } else {
          removeMembershipItem(m.membershipId);
          completedLabels.push(`Adhésion ${m.groupName}`);
        }
      }

      setCheckoutSuccess(
        `Paiement validé avec succès (${completedLabels.join(' + ')}). Retrouvez vos suivis dans votre Espace Membre.`
      );
    } catch (err) {
      if (err.status === 401) {
        setCheckoutError('Session expirée. Reconnectez-vous pour finaliser le paiement.');
      } else {
        setCheckoutError(err.message || 'Erreur lors de la validation du paiement.');
      }
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="site-header">
        <div className="container site-header__inner">
          <Link to="/" className="brand-mark" onClick={() => setMobileOpen(false)}>
            <img
              src="/assets/official/logo-amp.png"
              alt="Logo Association Montpellier Parkour"
              style={{
                width: 34,
                height: 34,
                objectFit: 'contain',
                borderRadius: 6,
                backgroundColor: '#FFFFFF',
                padding: 2,
              }}
            />
            <span>Montpellier Parkour</span>
          </Link>

          <nav className="nav-links" aria-label="Navigation principale">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="nav-actions nav-actions--desktop">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setChatOpen(true);
                }}
                className="chat-nav-btn"
                aria-label={`Ouvrir la messagerie (${chatUnread} non lus)`}
              >
                <MessageSquare size={15} className="text-accent-light" />
                <span>Messages</span>
                {chatUnread > 0 && <span className="cart-badge chat-badge">{chatUnread}</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenCart}
              className="cart-btn"
              aria-label={`Ouvrir le panier (${itemCount} articles)`}
            >
              <ShoppingBag size={15} className="text-accent-light" />
              <span>Panier</span>
              <span className="cart-badge">{itemCount}</span>
            </button>

            {isAuthenticated ? (
              <>
                <Link to="/espace-membre" className="btn btn-sm btn-outline-light">
                  <User size={15} />
                  <span>{user?.firstName || 'Espace Membre'}</span>
                </Link>
                {isAdmin && (
                  <Link to="/admin" className="btn btn-sm btn-primary">
                    <Shield size={15} />
                    <span>Admin</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn btn-sm btn-outline-light"
                  title="Déconnexion"
                  aria-label="Déconnexion"
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <>
                <Link to="/connexion" className="btn btn-sm btn-outline-light">
                  <LogIn size={15} />
                  <span>Connexion</span>
                </Link>
                <Link to="/adhesion" className="btn btn-sm btn-primary">
                  Rejoindre l’AMP
                </Link>
              </>
            )}
          </div>

          <div className="mobile-header-actions">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setChatOpen(true);
                }}
                className="chat-nav-btn"
                aria-label={`Ouvrir la messagerie (${chatUnread} non lus)`}
              >
                <MessageSquare size={16} className="text-accent-light" />
                {chatUnread > 0 && <span className="cart-badge chat-badge">{chatUnread}</span>}
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenCart}
              className="cart-btn"
              aria-label={`Ouvrir le panier (${itemCount} articles)`}
            >
              <ShoppingBag size={16} className="text-accent-light" />
              <span className="cart-badge">{itemCount}</span>
            </button>
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="mobile-drawer">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </NavLink>
            ))}
            <div style={{ height: 1, backgroundColor: 'var(--border-light)', margin: '8px 0' }} />
            {isAuthenticated ? (
              <>
                <Link
                  to="/espace-membre"
                  className="btn btn-outline-light"
                  onClick={() => setMobileOpen(false)}
                >
                  <User size={16} />
                  <span>Espace Membre</span>
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    className="btn btn-primary"
                    onClick={() => setMobileOpen(false)}
                  >
                    <Shield size={16} />
                    <span>Cockpit Admin</span>
                  </Link>
                )}
                <button type="button" onClick={handleLogout} className="btn btn-outline-light">
                  <LogOut size={16} />
                  <span>Déconnexion</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/connexion"
                  className="btn btn-outline-light"
                  onClick={() => setMobileOpen(false)}
                >
                  <LogIn size={16} />
                  <span>Connexion</span>
                </Link>
                <Link
                  to="/adhesion"
                  className="btn btn-primary"
                  onClick={() => setMobileOpen(false)}
                >
                  Rejoindre l’AMP
                </Link>
              </>
            )}
          </div>
        )}
      </header>

      <main style={{ flex: 1 }}>{children}</main>

      {/* Slide-over Global Cart Drawer */}
      {isDrawerOpen && (
        <div
          className="cart-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Panier global AMP"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
        >
          <aside className="cart-drawer">
            <div className="cart-drawer__header">
              <div className="flex-row">
                <ShoppingBag size={18} className="text-accent-light" />
                <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                  Panier ({itemCount})
                </h2>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                className="btn btn-sm btn-outline-light"
                aria-label="Fermer le panier"
              >
                <X size={16} />
              </button>
            </div>

            <div className="cart-drawer__body">
              {checkoutSuccess && (
                <div className="alert alert-success">
                  <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                  <div style={{ fontSize: '0.86rem' }}>
                    <div>{checkoutSuccess}</div>
                    <Link
                      to="/espace-membre"
                      onClick={closeDrawer}
                      className="font-mono"
                      style={{ display: 'inline-block', marginTop: 8, textDecoration: 'underline', fontWeight: 700 }}
                    >
                      Ouvrir mon Espace Membre
                    </Link>
                  </div>
                </div>
              )}

              {checkoutError && (
                <div className="alert alert-danger">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <div style={{ fontSize: '0.86rem' }}>
                    <div>{checkoutError}</div>
                    {!isAuthenticated && (
                      <Link
                        to="/connexion"
                        onClick={closeDrawer}
                        className="font-mono"
                        style={{ display: 'inline-block', marginTop: 6, textDecoration: 'underline', fontWeight: 700 }}
                      >
                        Se connecter maintenant
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {items.length === 0 ? (
                <div className="card card-offwhite" style={{ textAlign: 'center', padding: 28 }}>
                  <ShoppingBag size={28} className="text-accent-light" style={{ margin: '0 auto 12px' }} />
                  <div className="font-display" style={{ textTransform: 'uppercase', fontSize: '1rem' }}>
                    Votre panier est vide
                  </div>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.86rem' }}>
                    Ajoutez un article de la boutique ou finalisez une demande d’adhésion pour
                    régler en une seule fois.
                  </p>
                  <div className="flex-row mt-3" style={{ justifyContent: 'center' }}>
                    <Link to="/boutique" onClick={closeDrawer} className="btn btn-sm btn-outline-light">
                      Voir la boutique
                    </Link>
                    <Link to="/adhesion" onClick={closeDrawer} className="btn btn-sm btn-primary">
                      Adhérer
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {membershipItems.length > 0 && (
                    <div>
                      <div className="eyebrow mb-2">Adhésions ({membershipItems.length})</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {membershipItems.map((m) => (
                          <div
                            key={`membership-${m.membershipId}`}
                            className="card card-offwhite accent-bar-left"
                            style={{ padding: 14 }}
                          >
                            <div className="flex-between">
                              <div className="flex-row" style={{ gap: 6 }}>
                                <UserCheck size={15} className="text-accent-light" />
                                <strong style={{ fontSize: '0.94rem' }}>{m.groupName}</strong>
                              </div>
                              <strong className="font-mono text-accent-light">
                                {formatEur(m.finalPriceCents)}
                              </strong>
                            </div>
                            <div className="text-muted-light mt-1" style={{ fontSize: '0.82rem' }}>
                              Pratiquant : {m.participantName || 'Adhérent AMP'}
                            </div>
                            <div className="flex-between mt-2">
                              {m.promoCode ? (
                                <span className="badge badge-accent-light font-mono">
                                  Code : {m.promoCode}
                                </span>
                              ) : (
                                <span className="badge badge-neutral-light font-mono">
                                  Dossier #{m.membershipId}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => removeMembershipItem(m.membershipId)}
                                className="btn btn-sm btn-outline-light"
                                style={{ padding: '4px 8px' }}
                                aria-label="Retirer cette adhésion du panier"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {shopItems.length > 0 && (
                    <div>
                      <div className="eyebrow mb-2">Boutique ({shopItems.reduce((s, i) => s + i.quantity, 0)})</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {shopItems.map((item) => (
                          <div
                            key={`shop-${item.productId}-${item.variantId}`}
                            className="card card-offwhite"
                            style={{ padding: 14 }}
                          >
                            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                              <div className="cart-item-thumb" style={{ borderColor: 'var(--border-light)', backgroundColor: 'var(--bg-white)' }}>
                                {item.imageUrl && !failedCartImages[`${item.productId}-${item.variantId}`] ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    onError={() =>
                                      setFailedCartImages((prev) => ({
                                        ...prev,
                                        [`${item.productId}-${item.variantId}`]: true,
                                      }))
                                    }
                                  />
                                ) : (
                                  <ShoppingBag size={18} className="text-accent-light" />
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="flex-between">
                                  <strong style={{ fontSize: '0.92rem' }}>{item.name}</strong>
                                  <span className="font-mono text-accent-light">
                                    {formatEur(item.unitPriceCents * item.quantity)}
                                  </span>
                                </div>
                                <div
                                  className="text-muted-light font-mono"
                                  style={{ fontSize: '0.76rem', marginTop: 2 }}
                                >
                                  {item.variantLabel}
                                </div>
                                <div className="flex-between mt-2">
                                  <div className="flex-row" style={{ gap: 6 }}>
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-light"
                                      style={{ padding: '4px 8px' }}
                                      onClick={() =>
                                        updateShopQuantity(item.productId, item.variantId, -1)
                                      }
                                      aria-label="Diminuer la quantité"
                                    >
                                      <Minus size={13} />
                                    </button>
                                    <span
                                      className="font-mono"
                                      style={{ minWidth: 20, textAlign: 'center' }}
                                    >
                                      {item.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-light"
                                      style={{ padding: '4px 8px' }}
                                      onClick={() =>
                                        updateShopQuantity(item.productId, item.variantId, 1)
                                      }
                                      aria-label="Augmenter la quantité"
                                    >
                                      <Plus size={13} />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-light"
                                    style={{ padding: '4px 8px' }}
                                    onClick={() => removeShopItem(item.productId, item.variantId)}
                                    aria-label="Retirer l’article"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {items.length > 0 && (
              <div className="cart-drawer__footer">
                <div className="flex-between mb-2">
                  <span className="text-muted-light">Total à régler</span>
                  <strong className="font-mono text-accent-light" style={{ fontSize: '1.25rem' }}>
                    {formatEur(totalCents)}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={handleCheckoutAll}
                  disabled={checkingOut}
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                >
                  <span>{checkingOut ? 'Traitement en cours...' : 'Valider et payer'}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {isAuthenticated && (
        <ChatDrawer
          isOpen={chatOpen}
          onClose={() => setChatOpen(false)}
          onUnreadChange={setChatUnread}
        />
      )}

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <div className="brand-mark">
                <img
                  src="/assets/official/logo-amp.png"
                  alt="Logo Association Montpellier Parkour"
                  style={{
                    width: 36,
                    height: 36,
                    objectFit: 'contain',
                    borderRadius: 6,
                    backgroundColor: '#FFFFFF',
                    padding: 2,
                  }}
                />
                <span>Montpellier Parkour</span>
              </div>
              <p className="text-muted-dark mt-2" style={{ fontSize: '0.9rem', maxWidth: 340 }}>
                Association loi 1901 fondée en 2009, 100 % bénévole, affiliée à la Fédération de
                Parkour (FPK). Transmission de l’art du déplacement à Montpellier.
              </p>
              <div className="flex-row mt-2" style={{ alignItems: 'center', gap: 10 }}>
                <span className="badge badge-accent-dark">Affiliée FPK</span>
                <span className="badge badge-neutral-dark">Depuis 2009</span>
              </div>
              <div
                className="flex-row mt-3"
                style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    backgroundColor: '#FFFFFF',
                    border: '1px solid var(--border-dark)',
                  }}
                  title="Fédération de Parkour (FPK)"
                >
                  <img
                    src="/assets/official/logo-fpk.png"
                    alt="Logo Fédération de Parkour (FPK)"
                    style={{ height: 24, width: 'auto', objectFit: 'contain' }}
                  />
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    backgroundColor: '#FFFFFF',
                    border: '1px solid var(--border-dark)',
                  }}
                  title="Partenaire TeamPulse"
                >
                  <img
                    src="/assets/official/logo-teampulse.png"
                    alt="Logo TeamPulse"
                    style={{ height: 22, width: 'auto', objectFit: 'contain' }}
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="footer-heading">Pratique &amp; Plateforme</div>
              <ul className="footer-list">
                <li>
                  <Link to="/cours">Cours 10-14 ans &amp; +15 ans</Link>
                </li>
                <li>
                  <Link to="/stages">Stages &amp; Billetterie QR</Link>
                </li>
                <li>
                  <Link to="/boutique">Boutique officielle</Link>
                </li>
                <li>
                  <Link to="/adhesion">Adhésions &amp; Pass’Sport</Link>
                </li>
              </ul>
            </div>

            <div>
              <div className="footer-heading">Association</div>
              <ul className="footer-list">
                <li>
                  <Link to="/association">Histoire, Équipe &amp; Spots</Link>
                </li>
                <li>
                  <Link to="/documents">Documents &amp; Règlement</Link>
                </li>
                <li>
                  <Link to="/espace-membre">Espace Membre PWA</Link>
                </li>
                <li>
                  <Link to="/contact">Contact &amp; Essai gratuit</Link>
                </li>
              </ul>
            </div>

            <div>
              <div className="footer-heading">Terrain &amp; Réseaux</div>
              <ul className="footer-list">
                <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <MapPin size={15} className="text-accent" />
                  <span>Montpellier &amp; Palais Univ. des sports</span>
                </li>
                <li>
                  <a
                    href="mailto:contact@montpellierparkour.fr"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <Mail size={15} className="text-accent" />
                    <span>contact@montpellierparkour.fr</span>
                  </a>
                </li>
                <li className="flex-row mt-1">
                  <a
                    href="https://instagram.com"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-dark"
                    aria-label="Instagram Montpellier Parkour"
                  >
                    <Instagram size={15} />
                  </a>
                  <a
                    href="https://youtube.com"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-dark"
                    aria-label="YouTube Montpellier Parkour"
                  >
                    <Youtube size={15} />
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Association Montpellier Parkour (AMP) - Loi 1901.</span>
            <div className="flex-row">
              <Link to="/documents">Mentions légales &amp; RGPD</Link>
              <span>•</span>
              <Link to="/documents">Règlement intérieur</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
