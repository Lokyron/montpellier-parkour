import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, MapPin, ArrowRight, Pencil } from 'lucide-react';
import { api } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { FALLBACK_PRODUCTS } from '../data/ampData';

export default function Boutique() {
  const { isAdmin, hasRole } = useAuth();
  const canEditShop = isAdmin && hasRole('super_admin', 'secretaire', 'tresoriere');
  const { addShopItem, openDrawer, itemCount, totalCents } = useCart();
  const [products, setProducts] = useState(FALLBACK_PRODUCTS);
  const [selectedVariants, setSelectedVariants] = useState({});
  const [failedImages, setFailedImages] = useState({});
  const [loading, setLoading] = useState(true);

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
    const vId = selectedVariants[product.id];
    return product.variants?.find((v) => String(v.id) === String(vId)) || product.variants?.[0] || null;
  };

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
    openDrawer();
  };

  const totalEur = (totalCents / 100).toFixed(2).replace(/\.00$/, '');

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
          <div className="flex-between mb-3" style={{ gap: 16 }}>
            <div className="alert alert-info" style={{ flex: '1 1 480px' }}>
              <MapPin size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
              <div>
                <strong>Retrait aux entraînements uniquement :</strong> vos commandes sont remises en
                main propre par les encadrants lors des cours hebdomadaires (zéro frais de livraison).
              </div>
            </div>

            <button type="button" onClick={openDrawer} className="btn btn-dark">
              <ShoppingBag size={16} className="text-accent" />
              <span>
                Panier ({itemCount}) - {totalEur} €
              </span>
              <ArrowRight size={15} />
            </button>
          </div>

          {loading ? (
            <div className="card card-offwhite">Chargement du catalogue...</div>
          ) : (
            <div className="grid grid-3">
              {products.map((prod, idx) => {
                const price =
                  prod.price_cents != null
                    ? prod.price_cents / 100
                    : (prod.priceEur ?? prod.price_eur ?? 0);
                const activeVariant = getSelectedVariant(prod);
                const stock = activeVariant?.stock ?? 0;

                return (
                  <article
                    key={prod.id}
                    className="card card-offwhite accent-bar-top"
                    style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                  >
                    <div>
                      <div className="product-media img-zoom-wrap">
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
                            <ShoppingBag size={28} className="text-accent" />
                            <span>{prod.category || 'AMP Officiel'}</span>
                          </div>
                        )}
                      </div>
                      <div className="panel-header" style={{ paddingBottom: 10, marginBottom: 12 }}>
                        <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                          {String(idx + 1).padStart(2, '0')} / {prod.category}
                        </span>
                        {stock > 5 ? (
                          <span className="badge badge-success font-mono">{stock} en stock</span>
                        ) : stock > 0 ? (
                          <span className="badge badge-warning font-mono">Plus que {stock}</span>
                        ) : (
                          <span className="badge badge-danger font-mono">Rupture</span>
                        )}
                      </div>

                      <div className="flex-between mt-2">
                        <h2 className="display-md" style={{ fontSize: '1.18rem' }}>
                          {prod.name}
                        </h2>
                        <span className="font-mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                          {price} €
                        </span>
                      </div>

                      <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem' }}>
                        {prod.description}
                      </p>
                    </div>

                    <div className="mt-3">
                      {prod.variants?.length > 0 && (
                        <label className="field mb-2">
                          <span className="field-label">Taille / Variante</span>
                          <select
                            className="select"
                            value={activeVariant?.id || ''}
                            onChange={(e) =>
                              setSelectedVariants((prev) => ({
                                ...prev,
                                [prod.id]: e.target.value,
                              }))
                            }
                          >
                            {prod.variants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label} ({v.stock > 0 ? `${v.stock} dispo` : 'Épuisé'})
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <button
                        type="button"
                        disabled={stock <= 0}
                        onClick={() => handleAddToCart(prod)}
                        className="btn btn-dark"
                        style={{ width: '100%' }}
                      >
                        <ShoppingBag size={16} />
                        <span>{stock > 0 ? 'Ajouter au panier' : 'Indisponible'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
