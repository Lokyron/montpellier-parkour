import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'amp_cart_v1';

const CartContext = createContext(null);

function loadStoredCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(loadStoredCart);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const toggleDrawer = useCallback(() => setIsDrawerOpen((prev) => !prev), []);

  const addShopItem = useCallback((item) => {
    setItems((prev) => {
      const idx = prev.findIndex(
        (entry) =>
          entry.type === 'shop' &&
          String(entry.productId) === String(item.productId) &&
          String(entry.variantId) === String(item.variantId)
      );
      if (idx !== -1) {
        const existing = prev[idx];
        const maxStock = item.maxStock ?? existing.maxStock ?? 99;
        const nextQty = Math.min(maxStock, existing.quantity + (item.quantity || 1));
        return prev.map((entry, i) => (i === idx ? { ...entry, quantity: nextQty, maxStock } : entry));
      }
      return [
        ...prev,
        {
          type: 'shop',
          productId: item.productId,
          variantId: item.variantId,
          name: item.name,
          variantLabel: item.variantLabel,
          unitPriceCents: Number(item.unitPriceCents) || 0,
          quantity: item.quantity || 1,
          imageUrl: item.imageUrl || null,
          maxStock: item.maxStock ?? 99,
        },
      ];
    });
  }, []);

  const addMembershipItem = useCallback((item) => {
    setItems((prev) => {
      const filtered = prev.filter(
        (entry) =>
          !(entry.type === 'membership' && String(entry.membershipId) === String(item.membershipId))
      );
      return [
        ...filtered,
        {
          type: 'membership',
          membershipId: item.membershipId,
          groupName: item.groupName,
          participantName: item.participantName,
          finalPriceCents: Number(item.finalPriceCents) || 0,
          promoCode: item.promoCode || null,
        },
      ];
    });
  }, []);

  const updateShopQuantity = useCallback((productId, variantId, delta) => {
    setItems((prev) =>
      prev
        .map((entry) => {
          if (
            entry.type !== 'shop' ||
            String(entry.productId) !== String(productId) ||
            String(entry.variantId) !== String(variantId)
          ) {
            return entry;
          }
          const next = entry.quantity + delta;
          if (next <= 0) return null;
          const maxStock = entry.maxStock ?? 99;
          if (next > maxStock) return entry;
          return { ...entry, quantity: next };
        })
        .filter(Boolean)
    );
  }, []);

  const removeShopItem = useCallback((productId, variantId) => {
    setItems((prev) =>
      prev.filter(
        (entry) =>
          !(
            entry.type === 'shop' &&
            String(entry.productId) === String(productId) &&
            String(entry.variantId) === String(variantId)
          )
      )
    );
  }, []);

  const removeMembershipItem = useCallback((membershipId) => {
    setItems((prev) =>
      prev.filter(
        (entry) =>
          !(entry.type === 'membership' && String(entry.membershipId) === String(membershipId))
      )
    );
  }, []);

  const clearShopItems = useCallback(() => {
    setItems((prev) => prev.filter((entry) => entry.type !== 'shop'));
  }, []);

  const clearMembershipItems = useCallback(() => {
    setItems((prev) => prev.filter((entry) => entry.type !== 'membership'));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const shopItems = useMemo(() => items.filter((i) => i.type === 'shop'), [items]);
  const membershipItems = useMemo(() => items.filter((i) => i.type === 'membership'), [items]);

  const itemCount = useMemo(
    () =>
      items.reduce(
        (sum, entry) => sum + (entry.type === 'shop' ? entry.quantity || 1 : 1),
        0
      ),
    [items]
  );

  const totalCents = useMemo(
    () =>
      items.reduce(
        (sum, entry) =>
          sum +
          (entry.type === 'shop'
            ? (entry.unitPriceCents || 0) * (entry.quantity || 1)
            : entry.finalPriceCents || 0),
        0
      ),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      shopItems,
      membershipItems,
      itemCount,
      totalCents,
      isDrawerOpen,
      openDrawer,
      closeDrawer,
      toggleDrawer,
      addShopItem,
      addMembershipItem,
      updateShopQuantity,
      removeShopItem,
      removeMembershipItem,
      clearShopItems,
      clearMembershipItems,
      clearCart,
    }),
    [
      items,
      shopItems,
      membershipItems,
      itemCount,
      totalCents,
      isDrawerOpen,
      openDrawer,
      closeDrawer,
      toggleDrawer,
      addShopItem,
      addMembershipItem,
      updateShopQuantity,
      removeShopItem,
      removeMembershipItem,
      clearShopItems,
      clearMembershipItems,
      clearCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
