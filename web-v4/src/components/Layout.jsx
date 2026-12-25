import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  User,
  Shield,
  LogOut,
  LogIn,
  Instagram,
  Youtube,
  Facebook,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  MessageSquare,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api } from '../lib/api';
import { useSiteContent } from '../context/SiteContentContext';
import ChatDrawer from './ChatDrawer';
import StripeEmbeddedModal from './StripeEmbeddedModal';

const NAV_ITEMS = [
  { to: '/', label: 'Accueil', end: true },
  {
    to: '/association',
    label: "L'Association",
    children: [
      { to: '/association', label: "L'Asso & l'Équipe" },
      { to: '/cest-quoi-le-parkour', label: "C'est quoi le Parkour ?" },
      { to: '/carte-des-spots-et-voyages', label: 'Carte des Spots & Voyages' },
    ],
  },
  { to: '/cours-et-tarifs', label: 'Cours & Tarifs' },
  { to: '/stages-et-evenements', label: 'Stages & Événements' },
  { to: '/boutique', label: 'Boutique' },
  {
    to: '/contact-et-faq',
    label: 'Infos & Contact',
    children: [
      { to: '/contact-et-faq', label: 'Contact & FAQ' },
      { to: '/documents-et-rgpd', label: 'Documents & RGPD' },
    ],
  },
];

function formatEur(cents) {
  const value = (Number(cents) || 0) / 100;
  return Number.isInteger(value) ? `${value} €` : `${value.toFixed(2)} €`;
}

export default function Layout({ children }) {
  const { content } = useSiteContent();
  const g = content.global || {};
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutSuccess, setCheckoutSuccess] = useState('');
  const [failedCartImages, setFailedCartImages] = useState({});
  const [embeddedStripe, setEmbeddedStripe] = useState(null);
  const [pendingCheckoutQueue, setPendingCheckoutQueue] = useState([]);
  const [pendingCompletedLabels, setPendingCompletedLabels] = useState([]);
  const [shopPromoInput, setShopPromoInput] = useState('');
  const [shopPromoApplied, setShopPromoApplied] = useState(null);
  const [shopPromoError, setShopPromoError] = useState('');
  const [validatingShopPromo, setValidatingShopPromo] = useState(false);
  const [campaignMeta, setCampaignMeta] = useState(null);

  useEffect(() => {
    let active = true;
    api
      .get('/api/public/overview')
      .then((res) => {
        if (!active) return;
        const camp = res?.active_campaign;
        const open = camp ? Boolean(camp.is_open_now) : false;
        const season = camp?.season || res?.settings?.current_season || '2026–2027';
        setCampaignMeta({ open, season });
      })
      .catch(() => {
        // leave hidden on error
      });
    return () => {
      active = false;
    };
  }, []);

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
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  const toggleMobileGroup = (key) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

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

  const shopSubtotalCents = shopItems.reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);
  const membershipTotalCents = membershipItems.reduce((s, m) => s + Number(m.finalPriceCents || 0), 0);
  const displayTotalCents = shopPromoApplied
    ? Math.max(0, shopPromoApplied.final_price_cents) + membershipTotalCents
    : totalCents;

  useEffect(() => {
    setShopPromoApplied(null);
    setShopPromoError('');
  }, [shopSubtotalCents, shopItems.length]);

  const handleApplyShopPromo = async (e) => {
    e?.preventDefault();
    const cleaned = shopPromoInput.trim().toUpperCase();
    if (!cleaned) {
      setShopPromoApplied(null);
      setShopPromoError('');
      return;
    }
    setValidatingShopPromo(true);
    setShopPromoError('');
    try {
      const res = await api.post('/api/promos/validate', {
        code: cleaned,
        context: 'shop',
        product_ids: shopItems.map((i) => i.productId),
        base_price_cents: shopSubtotalCents,
      });
      setShopPromoApplied({ code: cleaned, ...res });
    } catch (err) {
      setShopPromoApplied(null);
      setShopPromoError(err.message || 'Code promo invalide pour ce panier.');
    } finally {
      setValidatingShopPromo(false);
    }
  };

  const processCheckoutQueue = async (queue, initialCompletedLabels = []) => {
    const completedLabels = [...initialCompletedLabels];
    setCheckingOut(true);
    setCheckoutError('');

    try {
      for (let idx = 0; idx < queue.length; idx += 1) {
        const step = queue[idx];
        const remainingQueue = queue.slice(idx + 1);

        if (step.kind === 'shop') {
          const shopRes = await api.post('/api/shop/checkout', {
            items: step.items.map((i) => ({
              variant_id: i.variantId,
              quantity: i.quantity,
            })),
            promo_code: step.promoCode || undefined,
          });
          const label = `Commande boutique #${shopRes?.order?.id || 'AMP'}`;

          if (shopRes?.sessionId?.startsWith('cs_demo_')) {
            await api.post('/api/payments/demo-confirm', {
              session_id: shopRes.sessionId,
              type: 'order',
              entity_id: shopRes.order?.id,
            });
            clearShopItems();
            completedLabels.push(label);
          } else if (shopRes?.clientSecret) {
            setPendingCheckoutQueue(remainingQueue);
            setPendingCompletedLabels(completedLabels);
            closeDrawer();
            setEmbeddedStripe({
              kind: 'shop',
              clientSecret: shopRes.clientSecret,
              sessionId: shopRes.sessionId,
              title: `Boutique AMP - Commande #${shopRes.order?.id || ''}`,
              subtitle: 'Paiement sécurisé par carte',
              label,
            });
            return;
          } else if (shopRes?.checkoutUrl) {
            window.location.href = shopRes.checkoutUrl;
            return;
          } else {
            clearShopItems();
            completedLabels.push(label);
          }
        } else if (step.kind === 'membership') {
          const m = step.membership;
          const mRes = await api.post(`/api/memberships/${m.membershipId}/checkout`);
          const label = `Adhésion ${m.groupName}`;

          if (mRes?.mode === 'free' || mRes?.activated) {
            removeMembershipItem(m.membershipId);
            completedLabels.push(label);
          } else if (mRes?.sessionId?.startsWith('cs_demo_')) {
            await api.post('/api/payments/demo-confirm', {
              session_id: mRes.sessionId,
              type: 'membership',
              entity_id: m.membershipId,
            });
            removeMembershipItem(m.membershipId);
            completedLabels.push(label);
          } else if (mRes?.clientSecret) {
            setPendingCheckoutQueue(remainingQueue);
            setPendingCompletedLabels(completedLabels);
            closeDrawer();
            setEmbeddedStripe({
              kind: 'membership',
              membershipId: m.membershipId,
              clientSecret: mRes.clientSecret,
              sessionId: mRes.sessionId,
              title: `Adhésion ${m.groupName}`,
              subtitle: 'Paiement sécurisé par carte',
              label,
            });
            return;
          } else if (mRes?.checkoutUrl) {
            window.location.href = mRes.checkoutUrl;
            return;
          } else {
            removeMembershipItem(m.membershipId);
            completedLabels.push(label);
          }
        }
      }

      setPendingCheckoutQueue([]);
      setPendingCompletedLabels([]);
      if (completedLabels.length > 0) {
        setCheckoutSuccess(
          `Paiement validé avec succès (${completedLabels.join(' + ')}). Retrouvez vos suivis dans votre Espace Membre.`
        );
      }
      openDrawer();
    } catch (err) {
      setPendingCheckoutQueue([]);
      setPendingCompletedLabels([]);
      if (err.status === 401) {
        setCheckoutError('Session expirée. Reconnectez-vous pour finaliser le paiement.');
      } else {
        setCheckoutError(err.message || 'Erreur lors de la validation du paiement.');
      }
      openDrawer();
    } finally {
      setCheckingOut(false);
    }
  };

  const handleCheckoutAll = async () => {
    if (items.length === 0) return;

    if (!isAuthenticated) {
      setCheckoutError('Connectez-vous à votre compte AMP pour valider et régler votre panier.');
      return;
    }

    setCheckoutError('');
    setCheckoutSuccess('');

    const queue = [];
    if (shopItems.length > 0) {
      queue.push({
        kind: 'shop',
        items: [...shopItems],
        promoCode: shopPromoApplied?.code || null,
      });
    }
    for (const m of membershipItems) {
      queue.push({
        kind: 'membership',
        membership: m,
      });
    }

    await processCheckoutQueue(queue, []);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="t4-topbar">
        <div className="container t4-topbar__main">
          <Link to="/" className="t4-brand" onClick={() => setMobileOpen(false)}>
            <img
              src={g.header_logo || '/assets/official/drive/visuel-face.webp'}
              alt={`Logo ${g.brand_title || 'Association Montpellier Parkour'}`}
              className="t4-brand__logo"
            />
            <span>
              <span className="t4-brand__name">{g.brand_title || 'Montpellier Parkour'}</span>
              <span className="t4-brand__sub">{g.brand_subtitle || 'Association Loi 1901 • Affiliée FPK depuis 2009'}</span>
            </span>
          </Link>

          <div className="t4-topbar__actions">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setChatOpen(true);
                }}
                className="t4-pill-btn t4-topbar__desktop-only"
                aria-label={`Ouvrir la messagerie (${chatUnread} non lus)`}
              >
                <MessageSquare size={15} className="text-accent-light" />
                <span className="hide-sm">Canaux</span>
                {chatUnread > 0 && <span className="t4-pill-count">{chatUnread}</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenCart}
              className="t4-pill-btn"
              aria-label={`Ouvrir le panier (${itemCount} articles)`}
            >
              <ShoppingBag size={15} className="text-accent-light" />
              <span className="hide-sm">Panier</span>
              <span className="t4-pill-count">{itemCount}</span>
            </button>

            {isAuthenticated ? (
              <>
                <Link to="/espace-membre" className="t4-account-cta is-logged-in t4-topbar__desktop-only">
                  <User size={15} />
                  <span>{user?.firstName || 'Espace Membre'}</span>
                </Link>
                {isAdmin && (
                  <Link to="/admin" className="t4-account-cta t4-topbar__desktop-only">
                    <Shield size={15} />
                    <span>Admin</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="t4-pill-btn t4-topbar__desktop-only"
                  title="Déconnexion"
                  aria-label="Déconnexion"
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <Link to="/connexion" className="t4-account-cta t4-topbar__desktop-only">
                <User size={15} />
                <span>Se connecter / S&apos;inscrire</span>
              </Link>
            )}

            <button
              type="button"
              className="t4-burger-btn"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        <nav className="t4-tabbar" aria-label="Navigation principale">
          <div className="container t4-tabbar__inner">
            <div className="t4-tabbar__list" role="tablist">
              {NAV_ITEMS.map((item) => {
                if (item.children) {
                  const isParentActive = item.children.some((c) => location.pathname === c.to);
                  return (
                    <div key={item.to} className="t4-nav-dropdown">
                      <Link
                        to={item.to}
                        className={`t4-nav-tab${isParentActive ? ' is-active' : ''}`}
                      >
                        <span>{item.label}</span>
                        <ChevronDown size={13} />
                      </Link>
                      <div className="t4-dropdown-menu" role="menu">
                        {item.children.map((sub) => (
                          <NavLink
                            key={sub.to}
                            to={sub.to}
                            className={({ isActive }) =>
                              `t4-dropdown-item${isActive ? ' is-active' : ''}`
                            }
                            role="menuitem"
                          >
                            {sub.label}
                          </NavLink>
                        ))}
                      </div>
                    </div>
                  );
                }
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `t4-nav-tab${isActive ? ' is-active' : ''}`}
                  >
                    {item.label}
                  </NavLink>
                );
              })}
              <NavLink
                to="/adhesion"
                className={({ isActive }) =>
                  `t4-nav-tab t4-nav-tab--highlight${isActive ? ' is-active' : ''}`
                }
              >
                <UserCheck size={14} />
                <span>Adhésion</span>
              </NavLink>
            </div>

            {campaignMeta?.open && (
              <div className="t4-tabbar__meta">
                <span className="t4-dot-live" aria-hidden="true" />
                <span>SAISON {campaignMeta.season} OUVERTE</span>
              </div>
            )}
          </div>
        </nav>
      </header>

      <main style={{ flex: 1 }}>
        <div key={location.pathname} className="t4-page-enter">
          {children}
        </div>
      </main>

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
                            {Number(m.holdAmountCents) > Number(m.finalPriceCents) && (
                              <div
                                className="mt-2"
                                style={{
                                  fontSize: '0.78rem',
                                  padding: '6px 8px',
                                  borderRadius: 6,
                                  backgroundColor: 'rgba(217, 119, 6, 0.1)',
                                  color: '#92400E',
                                  lineHeight: 1.4,
                                }}
                              >
                                Empreinte bancaire Stripe :{' '}
                                <strong>{formatEur(m.holdAmountCents)}</strong> autorisés
                                temporairement avant prélèvement réduit de{' '}
                                <strong>{formatEur(m.finalPriceCents)}</strong> après vérification.
                              </div>
                            )}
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
                {shopItems.length > 0 && (
                  <div className="mb-3" style={{ borderBottom: '1px solid var(--border-light)', paddingBottom: 12 }}>
                    <form onSubmit={handleApplyShopPromo} className="flex-row" style={{ gap: 6 }}>
                      <input
                        className="input font-mono"
                        style={{ flex: 1, padding: '6px 10px', fontSize: '0.84rem' }}
                        placeholder="Code promo boutique"
                        value={shopPromoInput}
                        onChange={(e) => setShopPromoInput(e.target.value)}
                      />
                      <button
                        type="submit"
                        disabled={validatingShopPromo}
                        className="btn btn-sm btn-outline-light"
                      >
                        {validatingShopPromo ? '...' : 'Appliquer'}
                      </button>
                    </form>
                    {shopPromoError && (
                      <div style={{ color: 'var(--status-danger)', fontSize: '0.78rem', marginTop: 4 }}>
                        {shopPromoError}
                      </div>
                    )}
                    {shopPromoApplied && (
                      <div className="flex-between mt-2" style={{ fontSize: '0.82rem', color: '#059669' }}>
                        <span>
                          Code <strong>{shopPromoApplied.code}</strong> appliqué (-{formatEur(shopPromoApplied.discount_cents)})
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '2px 6px', fontSize: '0.76rem' }}
                          onClick={() => {
                            setShopPromoApplied(null);
                            setShopPromoInput('');
                          }}
                        >
                          Retirer
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex-between mb-2">
                  <span className="text-muted-light">Total à régler</span>
                  <strong className="font-mono text-accent-light" style={{ fontSize: '1.25rem' }}>
                    {formatEur(displayTotalCents)}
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

      {mobileOpen &&
        createPortal(
          <div
            className="t4-mobile-drawer-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileOpen(false);
            }}
          >
            <aside
              id="mobile-nav-drawer"
              className="t4-mobile-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Menu de navigation"
            >
              <div className="t4-mobile-drawer__header">
                <div className="t4-mobile-drawer__brand">
                  <img
                    src="/assets/official/drive/visuel-face.webp"
                    alt="Logo Association Montpellier Parkour"
                    className="t4-mobile-drawer__brand-logo"
                  />
                  <span className="t4-mobile-drawer__brand-title">Montpellier Parkour</span>
                </div>
                <button
                  type="button"
                  className="t4-mobile-drawer__close"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Fermer le menu"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="t4-mobile-drawer__body">
                <Link
                  to="/adhesion"
                  className="t4-mobile-drawer__cta"
                  onClick={() => setMobileOpen(false)}
                >
                  <UserCheck size={18} />
                  <span>Adhésion &amp; Inscription</span>
                </Link>

                <div className="t4-mobile-drawer__account">
                  {isAuthenticated ? (
                    <>
                      <div className="t4-mobile-drawer__user">
                        <User size={16} className="text-accent-light" />
                        <span>
                          {user?.firstName
                            ? `${user.firstName} ${user.lastName || ''}`.trim()
                            : 'Membre AMP'}
                        </span>
                      </div>
                      <NavLink
                        to="/espace-membre"
                        className={({ isActive }) =>
                          `t4-mobile-drawer__action-btn${isActive ? ' is-active' : ''}`
                        }
                        onClick={() => setMobileOpen(false)}
                      >
                        <span className="t4-mobile-drawer__action-left">
                          <User size={16} />
                          <span>Espace Membre</span>
                        </span>
                      </NavLink>
                      {isAdmin && (
                        <NavLink
                          to="/admin"
                          className={({ isActive }) =>
                            `t4-mobile-drawer__action-btn${isActive ? ' is-active' : ''}`
                          }
                          onClick={() => setMobileOpen(false)}
                        >
                          <span className="t4-mobile-drawer__action-left">
                            <Shield size={16} />
                            <span>Admin</span>
                          </span>
                        </NavLink>
                      )}
                      <button
                        type="button"
                        className="t4-mobile-drawer__action-btn"
                        onClick={() => {
                          setMobileOpen(false);
                          setChatOpen(true);
                        }}
                      >
                        <span className="t4-mobile-drawer__action-left">
                          <MessageSquare size={16} className="text-accent-light" />
                          <span>Canaux</span>
                        </span>
                        {chatUnread > 0 && <span className="t4-pill-count">{chatUnread}</span>}
                      </button>
                      <button
                        type="button"
                        className="t4-mobile-drawer__action-btn t4-mobile-drawer__action-btn--danger"
                        onClick={handleLogout}
                      >
                        <span className="t4-mobile-drawer__action-left">
                          <LogOut size={16} />
                          <span>Déconnexion</span>
                        </span>
                      </button>
                    </>
                  ) : (
                    <NavLink
                      to="/connexion"
                      className={({ isActive }) =>
                        `t4-mobile-drawer__action-btn${isActive ? ' is-active' : ''}`
                      }
                      onClick={() => setMobileOpen(false)}
                    >
                      <span className="t4-mobile-drawer__action-left">
                        <LogIn size={16} className="text-accent-light" />
                        <span>Se connecter / S&apos;inscrire</span>
                      </span>
                    </NavLink>
                  )}
                </div>

                <nav className="t4-mobile-drawer__nav" aria-label="Navigation mobile">
                  {NAV_ITEMS.map((item) => {
                    if (item.children) {
                      const isParentActive = item.children.some((c) => location.pathname === c.to);
                      const isExpanded =
                        expandedGroups[item.to] !== undefined
                          ? expandedGroups[item.to]
                          : isParentActive;
                      return (
                        <div key={item.to}>
                          <button
                            type="button"
                            className={`t4-mobile-drawer__group-btn${isParentActive ? ' is-active' : ''}`}
                            aria-expanded={isExpanded}
                            onClick={() => toggleMobileGroup(item.to)}
                          >
                            <span>{item.label}</span>
                            <ChevronDown
                              size={16}
                              className={`t4-mobile-drawer__chevron${isExpanded ? ' is-open' : ''}`}
                            />
                          </button>
                          {isExpanded && (
                            <div className="t4-mobile-drawer__sublist">
                              {item.children.map((sub) => (
                                <NavLink
                                  key={sub.to}
                                  to={sub.to}
                                  className={({ isActive }) =>
                                    `t4-mobile-drawer__sublink${isActive ? ' is-active' : ''}`
                                  }
                                  onClick={() => setMobileOpen(false)}
                                >
                                  {sub.label}
                                </NavLink>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) =>
                          `t4-mobile-drawer__link${isActive ? ' is-active' : ''}`
                        }
                        onClick={() => setMobileOpen(false)}
                      >
                        {item.label}
                      </NavLink>
                    );
                  })}
                </nav>

                <div className="t4-mobile-drawer__social-block">
                  <div className="t4-mobile-drawer__social-title">Réseaux &amp; Avis</div>
                  <div className="t4-mobile-drawer__social-row">
                    <a
                      href="https://www.instagram.com/montpellierparkour/"
                      target="_blank"
                      rel="noreferrer"
                      className="t4-mobile-drawer__social-btn"
                      aria-label="Instagram Montpellier Parkour"
                      onClick={() => setMobileOpen(false)}
                    >
                      <Instagram size={15} />
                    </a>
                    <a
                      href="https://www.youtube.com/@ParkourAMP"
                      target="_blank"
                      rel="noreferrer"
                      className="t4-mobile-drawer__social-btn"
                      aria-label="YouTube Montpellier Parkour"
                      onClick={() => setMobileOpen(false)}
                    >
                      <Youtube size={15} />
                    </a>
                    <a
                      href="https://www.facebook.com/associationmontpellierparkour"
                      target="_blank"
                      rel="noreferrer"
                      className="t4-mobile-drawer__social-btn"
                      aria-label="Facebook Montpellier Parkour"
                      onClick={() => setMobileOpen(false)}
                    >
                      <Facebook size={15} />
                    </a>
                    <a
                      href="https://www.google.com/search?q=Association+Montpellier+Parkour+avis"
                      target="_blank"
                      rel="noreferrer"
                      className="t4-mobile-drawer__avis-btn"
                      onClick={() => setMobileOpen(false)}
                    >
                      Avis Google
                    </a>
                  </div>
                </div>

                {campaignMeta?.open && (
                  <div className="t4-mobile-drawer__season">
                    <span className="t4-dot-live" aria-hidden="true" />
                    <span>Saison {campaignMeta.season} ouverte</span>
                  </div>
                )}
              </div>
            </aside>
          </div>,
          document.body
        )}

      <footer className="site-footer">
        <div className="container">
          {/* Compact Mobile Footer (<= 768px) */}
          <div className="t4-footer-mobile">
            <div className="t4-footer-mobile__brand">
              <img
                src={g.footer_logo || '/assets/official/drive/visuel-face-blanc-trim.webp'}
                alt={`Logo ${g.brand_title || 'Association Montpellier Parkour'}`}
              />
              <div>
                <strong>{g.brand_title || 'Montpellier Parkour'}</strong>
                <span>Loi 1901 • Affiliée FPK • Depuis 2009</span>
              </div>
            </div>

            <div className="t4-footer-mobile__mid">
              <div className="t4-footer-mobile__partners">
                <div className="t4-footer-mobile__partner-pill" title="Fédération de Parkour (FPK)">
                  <img src={g.footer_fpk_logo || '/assets/official/logo-fpk.webp'} alt="Logo Fédération de Parkour (FPK)" />
                </div>
                <div className="t4-footer-mobile__partner-pill" title="Partenaire TeamPulse">
                  <img src={g.footer_teampulse_logo || '/assets/official/logo-teampulse.webp'} alt="Logo TeamPulse" />
                </div>
              </div>
              <div className="t4-footer-mobile__socials">
                <a
                  href={g.instagram_url || 'https://www.instagram.com/montpellier_parkour/'}
                  target="_blank"
                  rel="noreferrer"
                  className="t4-footer-mobile__social-btn"
                  aria-label="Instagram Montpellier Parkour"
                >
                  <Instagram size={15} />
                </a>
                <a
                  href={g.youtube_url || 'https://www.youtube.com/@montpellierparkour'}
                  target="_blank"
                  rel="noreferrer"
                  className="t4-footer-mobile__social-btn"
                  aria-label="YouTube Montpellier Parkour"
                >
                  <Youtube size={15} />
                </a>
                <a
                  href={g.facebook_url || 'https://www.facebook.com/MontpellierParkour/'}
                  target="_blank"
                  rel="noreferrer"
                  className="t4-footer-mobile__social-btn"
                  aria-label="Facebook Montpellier Parkour"
                >
                  <Facebook size={15} />
                </a>
              </div>
            </div>

            <div className="t4-footer-mobile__bottom">
              <div className="t4-footer-mobile__links">
                <Link to="/contact-et-faq">Contact &amp; FAQ</Link>
                <Link to="/documents-et-rgpd">Documents &amp; RGPD</Link>
                <a
                  href={g.google_reviews_url || 'https://www.google.com/search?q=Montpellier+Parkour+avis'}
                  target="_blank"
                  rel="noreferrer"
                >
                  Avis Google
                </a>
              </div>
              <span className="t4-footer-mobile__copy">
                © {new Date().getFullYear()} Association Montpellier Parkour (AMP) - Loi 1901.
              </span>
            </div>
          </div>

          {/* Desktop Footer (> 768px) */}
          <div className="footer-grid">
            <div>
              <div className="brand-mark" style={{ gap: 6 }}>
                <img
                  src={g.footer_logo || '/assets/official/drive/visuel-face-blanc-trim.webp'}
                  alt={`Logo ${g.brand_title || 'Association Montpellier Parkour'}`}
                  style={{
                    width: 62,
                    height: 61,
                    objectFit: 'contain',
                  }}
                />
                <span>{g.brand_title || 'Montpellier Parkour'}</span>
              </div>
              <p className="text-muted-dark mt-2" style={{ fontSize: '0.9rem', maxWidth: 340 }}>
                {g.footer_about}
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
                    src="/assets/official/logo-fpk.webp"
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
                    src="/assets/official/logo-teampulse.webp"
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
                  <Link to="/cours-et-tarifs">Cours 10-14 ans &amp; +15 ans</Link>
                </li>
                <li>
                  <Link to="/stages-et-evenements">Stages &amp; Événements</Link>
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
                  <Link to="/documents-et-rgpd">Documents &amp; RGPD</Link>
                </li>
                <li>
                  <Link to="/espace-membre">Espace Membre PWA</Link>
                </li>
                <li>
                  <Link to="/contact-et-faq">Contact &amp; FAQ</Link>
                </li>
              </ul>
            </div>

            <div>
              <div className="footer-heading">Réseaux &amp; Avis</div>
              <ul className="footer-list">
                <li className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <a
                    href="https://www.instagram.com/montpellierparkour/"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-dark"
                    aria-label="Instagram Montpellier Parkour"
                    title="Instagram"
                  >
                    <Instagram size={15} />
                  </a>
                  <a
                    href="https://www.youtube.com/@ParkourAMP"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-dark"
                    aria-label="YouTube Montpellier Parkour"
                    title="YouTube"
                  >
                    <Youtube size={15} />
                  </a>
                  <a
                    href="https://www.facebook.com/associationmontpellierparkour"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-dark"
                    aria-label="Facebook Montpellier Parkour"
                    title="Facebook"
                  >
                    <Facebook size={15} />
                  </a>
                </li>
                <li className="mt-1">
                  <a
                    href="https://www.google.com/search?q=Association+Montpellier+Parkour+avis"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-dark"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                    aria-label="Laisser un avis Google sur Association Montpellier Parkour"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.27 14.29c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                      />
                    </svg>
                    <span>Laisser un avis Google</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Association Montpellier Parkour (AMP) - Loi 1901.</span>
            <div className="flex-row">
              <Link to="/documents-et-rgpd">Mentions légales &amp; RGPD</Link>
              <span>•</span>
              <Link to="/documents-et-rgpd">Règlement intérieur</Link>
            </div>
          </div>
        </div>
      </footer>
      <StripeEmbeddedModal
        isOpen={Boolean(embeddedStripe)}
        clientSecret={embeddedStripe?.clientSecret}
        sessionId={embeddedStripe?.sessionId}
        title={embeddedStripe?.title}
        subtitle={embeddedStripe?.subtitle}
        onClose={() => {
          setEmbeddedStripe(null);
          setPendingCheckoutQueue([]);
          setPendingCompletedLabels([]);
          openDrawer();
        }}
        onCompleted={async () => {
          const current = embeddedStripe;
          const nextLabels = [...pendingCompletedLabels, current?.label || 'Paiement'];
          const nextQueue = [...pendingCheckoutQueue];

          if (current?.kind === 'shop') {
            clearShopItems();
          } else if (current?.kind === 'membership' && current?.membershipId) {
            removeMembershipItem(current.membershipId);
          }

          setEmbeddedStripe(null);

          if (nextQueue.length > 0) {
            await processCheckoutQueue(nextQueue, nextLabels);
          } else {
            setPendingCheckoutQueue([]);
            setPendingCompletedLabels([]);
            setCheckoutSuccess(
              `Paiement validé avec succès (${nextLabels.join(' + ')}). Retrouvez vos suivis dans votre Espace Membre.`
            );
            openDrawer();
          }
        }}
      />
    </div>
  );
}
