import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ShoppingBag, MapPin, Pencil, X, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { FALLBACK_PRODUCTS } from '../data/ampData';
import { ShopGridSkeleton } from '../components/Skeleton';

const SHOP_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'tshirt', label: 'T-shirts' },
  { key: 'sweat', label: 'Sweats' },
  { key: 'accessoire', label: 'Accessoires' },
];

function getProductFilterKey(prod) {
  const hay = `${prod?.category || ''} ${prod?.name || ''}`.toLowerCase();
  if (hay.includes('t-shirt') || hay.includes('tee') || hay.includes('tshirt')) return 'tshirt';
  if (hay.includes('sweat') || hay.includes('hoodie') || hay.includes('pull')) return 'sweat';
  return 'accessoire';
}

export default function Boutique() {
  const { isAdmin, hasRole } = useAuth();
  const canEditShop = isAdmin && hasRole('administrateur', 'president', 'secretaire', 'tresorier');
  const { addShopItem, openDrawer } = useCart();
  const [products, setProducts] = useState(FALLBACK_PRODUCTS);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedVariants, setSelectedVariants] = useState({});
  const [failedImages, setFailedImages] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeProduct, setActiveProduct] = useState(null);
  const [closingModal, setClosingModal] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  const handleOpenProduct = (prod) => {
    setClosingModal(false);
    setActiveImageIdx(0);
    setActiveProduct(prod);
  };

  const handleCloseProduct = () => {
    setClosingModal(true);
    setTimeout(() => {
      setActiveProduct(null);
      setClosingModal(false);
    }, 200);
  };

  useEffect(() => {
    let active = true;
    api
      .get('/api/shop/products')
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.products;
        if (list && list.length > 0) {
          setProducts(list);
          const defaults = {};
          list.forEach((p) => {
            if (p.variants?.length > 0) defaults[p.id] = p.variants[0].id;
          });
          setSelectedVariants(defaults);
        }
      })
      .catch(() => {
        const defaults = {};
        FALLBACK_PRODUCTS.forEach((p) => {
          if (p.variants?.length > 0) defaults[p.id] = p.variants[0].id;
        });
        setSelectedVariants(defaults);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const getSelectedVariant = (product) => {
    if (!product) return null;
    const vId = selectedVariants[product.id];
    return product.variants?.find((v) => String(v.id) === String(vId)) || product.variants?.[0] || null;
  };

  const getPriceEur = (prod) =>
    prod.price_cents != null ? prod.price_cents / 100 : (prod.priceEur ?? prod.price_eur ?? 0);

  const handleAddToCart = (product) => {
    const variant = getSelectedVariant(product);
    if (!variant || variant.stock <= 0) return;

    const unitPriceCents =
      product.price_cents != null
        ? Number(product.price_cents)
        : Math.round((product.priceEur ?? product.price_eur ?? 0) * 100);

    addShopItem({
      productId: product.id,
      variantId: variant.id,
      name: product.name,
      variantLabel: variant.label,
      unitPriceCents,
      quantity: 1,
      imageUrl: product.image_url || product.image || null,
      maxStock: variant.stock,
    });
    setActiveProduct(null);
    openDrawer();
  };

  const activeVariantModal = getSelectedVariant(activeProduct);
  const activeStockModal = activeVariantModal?.stock ?? 0;
  const filteredProducts =
    categoryFilter === 'all'
      ? products
      : products.filter((p) => getProductFilterKey(p) === categoryFilter);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div className="eyebrow">Équipement Officiel AMP</div>
            {canEditShop && (
              <Link to="/admin?tab=shop" className="admin-inline-edit-btn">
                <Pencil size={13} />
                <span>Éditer cette section</span>
              </Link>
            )}
          </div>
          <h1 className="display-xl mt-2">Boutique</h1>
          <p className="page-hero__lead">
            Textile technique et accessoires aux couleurs de Montpellier Parkour. Stocks suivis en
            temps réel et remise directe aux entraînements.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          <div className="alert alert-info mb-3">
            <MapPin size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
            <div>
              <strong>Retrait aux entraînements uniquement :</strong> vos commandes sont remises en
              main propre par les encadrants lors des cours hebdomadaires (zéro frais de livraison).
              Cliquez sur un article pour ouvrir sa fiche détaillée.
            </div>
          </div>

          <div className="flex-between mb-3 mp-shop-toolbar" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div className="flex-row mp-shop-filters" style={{ flexWrap: 'wrap' }}>
              {SHOP_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setCategoryFilter(f.key)}
                  className={`btn btn-sm ${categoryFilter === f.key ? 'btn-dark' : 'btn-outline-light'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-muted-light" style={{ fontSize: '0.82rem' }}>
              {filteredProducts.length} article{filteredProducts.length > 1 ? 's' : ''}
            </span>
          </div>

          {loading ? (
            <ShopGridSkeleton />
          ) : filteredProducts.length === 0 ? (
            <div className="card card-offwhite" style={{ padding: 28, textAlign: 'center' }}>
              <div className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                Aucun article dans cette catégorie
              </div>
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className="btn btn-sm btn-dark mt-2"
              >
                Afficher tout le catalogue
              </button>
            </div>
          ) : (
            <div className="shop-compact-grid">
              {filteredProducts.map((prod) => {
                const price = getPriceEur(prod);
                const totalStock = (prod.variants || []).reduce((sum, v) => sum + (v.stock || 0), 0);

                return (
                  <article
                    key={prod.id}
                    className="card card-offwhite shop-compact-card"
                    onClick={() => handleOpenProduct(prod)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenProduct(prod);
                      }
                    }}
                  >
                    <div className="shop-compact-card__media img-zoom-wrap">
                      {(prod.image_url || prod.image) && !failedImages[prod.id] ? (
                        <img
                          src={prod.image_url || prod.image}
                          alt={prod.name}
                          loading="lazy"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [prod.id]: true }))
                          }
                        />
                      ) : (
                        <div className="product-media__fallback">
                          <ShoppingBag size={24} className="text-accent" />
                          <span>{prod.category || 'AMP'}</span>
                        </div>
                      )}
                      <span className="shop-compact-card__cat">{prod.category || 'AMP'}</span>
                    </div>

                    <div className="shop-compact-card__body">
                      <h2 className="shop-compact-card__title">{prod.name}</h2>
                      <div className="flex-between" style={{ marginTop: 'auto', paddingTop: 8 }}>
                        <span className="font-mono" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                          {price} €
                        </span>
                        {totalStock > 0 ? (
                          <span className="shop-compact-card__cta">
                            <Eye size={14} />
                            <span>Fiche</span>
                          </span>
                        ) : (
                          <span className="badge badge-danger font-mono">Rupture</span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {activeProduct &&
        createPortal(
          <div
            className={`shop-overlay-backdrop${closingModal ? ' is-closing' : ''}`}
            onClick={handleCloseProduct}
            role="presentation"
          >
            <div
              className="shop-overlay-card"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={activeProduct.name}
            >
              <button
                type="button"
                className="shop-overlay-close"
                onClick={handleCloseProduct}
                aria-label="Fermer la fiche produit"
              >
                <X size={18} />
              </button>

              {(() => {
                const gallery =
                  Array.isArray(activeProduct.gallery) && activeProduct.gallery.length > 0
                    ? activeProduct.gallery
                    : [activeProduct.image_url || activeProduct.image].filter(Boolean);
                const safeIdx = gallery.length > 0 ? activeImageIdx % gallery.length : 0;
                const currentSrc = gallery[safeIdx];

                return (
                  <div className="shop-overlay-grid">
                    <div className="shop-overlay-media">
                      {currentSrc && !failedImages[activeProduct.id] ? (
                        <img
                          key={currentSrc}
                          src={currentSrc}
                          alt={`${activeProduct.name} (${safeIdx + 1}/${gallery.length})`}
                        />
                      ) : (
                        <div className="product-media__fallback" style={{ height: '100%' }}>
                          <ShoppingBag size={36} className="text-accent" />
                          <span>{activeProduct.category || 'AMP Officiel'}</span>
                        </div>
                      )}

                      {gallery.length > 1 && (
                        <>
                          <button
                            type="button"
                            className="shop-carousel-btn shop-carousel-btn--prev"
                            onClick={() =>
                              setActiveImageIdx((i) => (i - 1 + gallery.length) % gallery.length)
                            }
                            aria-label="Photo précédente"
                          >
                            <ChevronLeft size={18} />
                          </button>
                          <button
                            type="button"
                            className="shop-carousel-btn shop-carousel-btn--next"
                            onClick={() => setActiveImageIdx((i) => (i + 1) % gallery.length)}
                            aria-label="Photo suivante"
                          >
                            <ChevronRight size={18} />
                          </button>
                          <div className="shop-carousel-dots" aria-label="Sélectionner une photo">
                            {gallery.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                className={`shop-carousel-dot${idx === safeIdx ? ' is-active' : ''}`}
                                onClick={() => setActiveImageIdx(idx)}
                                aria-label={`Photo ${idx + 1}`}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="shop-overlay-info">
                <div className="flex-between" style={{ gap: 8 }}>
                  <span className="eyebrow">{activeProduct.category || 'Boutique AMP'}</span>
                  {activeStockModal > 5 ? (
                    <span className="badge badge-success font-mono">{activeStockModal} en stock</span>
                  ) : activeStockModal > 0 ? (
                    <span className="badge badge-warning font-mono">Plus que {activeStockModal}</span>
                  ) : (
                    <span className="badge badge-danger font-mono">Rupture</span>
                  )}
                </div>

                <h2 className="display-md mt-1">{activeProduct.name}</h2>
                <div className="font-mono mt-1" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--accent-hover)' }}>
                  {getPriceEur(activeProduct)} €
                </div>

                <p className="text-muted-light mt-2" style={{ fontSize: '0.94rem' }}>
                  {activeProduct.description}
                </p>

                {activeProduct.variants?.length > 0 && (
                  <label className="field mt-3">
                    <span className="field-label">Taille / Variante</span>
                    <select
                      className="select"
                      value={activeVariantModal?.id || ''}
                      onChange={(e) =>
                        setSelectedVariants((prev) => ({
                          ...prev,
                          [activeProduct.id]: e.target.value,
                        }))
                      }
                    >
                      {activeProduct.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} ({v.stock > 0 ? `${v.stock} dispo` : 'Épuisé'})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="mt-3" style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    disabled={activeStockModal <= 0}
                    onClick={() => handleAddToCart(activeProduct)}
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                  >
                    <ShoppingBag size={16} />
                    <span>{activeStockModal > 0 ? 'Ajouter au panier' : 'Indisponible'}</span>
                  </button>
                </div>
              </div>
            </div>
                );
              })()}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
