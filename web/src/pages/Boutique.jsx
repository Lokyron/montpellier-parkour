import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, MapPin, Pencil, X, Eye } from 'lucide-react';
import { api } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { FALLBACK_PRODUCTS } from '../data/ampData';

export default function Boutique() {
  const { isAdmin, hasRole } = useAuth();
  const canEditShop = isAdmin && hasRole('super_admin', 'secretaire', 'tresoriere');
  const { addShopItem, openDrawer } = useCart();
  const [products, setProducts] = useState(FALLBACK_PRODUCTS);
  const [selectedVariants, setSelectedVariants] = useState({});
  const [failedImages, setFailedImages] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeProduct, setActiveProduct] = useState(null);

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

          {loading ? (
            <div className="card card-offwhite">Chargement du catalogue...</div>
          ) : (
            <div className="shop-compact-grid">
              {products.map((prod) => {
                const price = getPriceEur(prod);
                const totalStock = (prod.variants || []).reduce((sum, v) => sum + (v.stock || 0), 0);

                return (
                  <article
                    key={prod.id}
                    className="card card-offwhite shop-compact-card"
                    onClick={() => setActiveProduct(prod)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveProduct(prod);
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

      {activeProduct && (
        <div
          className="shop-overlay-backdrop"
          onClick={() => setActiveProduct(null)}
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
              onClick={() => setActiveProduct(null)}
              aria-label="Fermer la fiche produit"
            >
              <X size={18} />
            </button>

            <div className="shop-overlay-grid">
              <div className="shop-overlay-media">
                {(activeProduct.image_url || activeProduct.image) && !failedImages[activeProduct.id] ? (
                  <img
                    src={activeProduct.image_url || activeProduct.image}
                    alt={activeProduct.name}
                  />
                ) : (
                  <div className="product-media__fallback" style={{ height: '100%' }}>
                    <ShoppingBag size={36} className="text-accent" />
                    <span>{activeProduct.category || 'AMP Officiel'}</span>
                  </div>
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
          </div>
        </div>
      )}
    </>
  );
}
