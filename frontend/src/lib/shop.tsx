"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import type { Cart, Home, Order } from "./types";

const EMPTY: Cart = { lines: [], item_count: 0, total: 0, balance: 0 };
const round = (n: number) => Math.round(n * 100) / 100;

type Shop = {
  home: Home;
  cart: Cart;
  qtyOf: (productId: number) => number;
  setQty: (productId: number, qty: number) => void;
  add: (productId: number) => void;
  remove: (productId: number) => void; // one fewer
  removeAll: (productId: number) => void; // delete the line
  placeOrder: () => Promise<Order>;
  cancelOrder: (orderId: number) => Promise<Order>; // gives the order's tokens back
  repeatOrder: (orderId: number) => Promise<string[]>; // returns packets that could not be added
  changeMilkman: (milkmanId: number) => Promise<void>;
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  notify: (message: string) => void;
  view: View; // what the customer picked on each page; kept while they move between pages
  setView: (change: Partial<View>) => void;
};

/** The screen choices that should still be there when the customer comes back to a page. */
export type View = { tab: string; query: string; month: string | null; walletFilter: "all" | "in" | "out" };
const FRESH_VIEW: View = { tab: "All", query: "", month: null, walletFilter: "all" };

const ShopContext = createContext<Shop | null>(null);

/** The cart as it will look once the server agrees, so taps feel instant. The server's answer replaces it. */
function withQty(cart: Cart, productId: number, qty: number, fallback?: Cart["lines"][number]): Cart {
  let lines = cart.lines.map((l) =>
    l.product_id === productId ? { ...l, quantity: qty, line_total: l.available ? round(l.price * qty) : 0 } : l);
  if (qty === 0) lines = lines.filter((l) => l.product_id !== productId);
  else if (!lines.some((l) => l.product_id === productId) && fallback) {
    lines = [...lines, { ...fallback, quantity: qty, line_total: round(fallback.price * qty) }];
  }
  const live = lines.filter((l) => l.available);
  const total = round(live.reduce((n, l) => n + l.line_total, 0));
  const count = live.reduce((n, l) => n + l.quantity, 0);
  return { lines, item_count: count, total, balance: cart.balance };
}

export function ShopProvider({ children }: { children: ReactNode }) {
  const [home, setHome] = useState<Home | null>(null);
  const [cart, setCart] = useState<Cart>(EMPTY);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [view, setViewState] = useState<View>(FRESH_VIEW);
  const setView = useCallback((change: Partial<View>) => setViewState((v) => ({ ...v, ...change })), []);

  const cartRef = useRef(cart); // always the latest cart, even between renders, for rapid taps
  const seq = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const applyCart = useCallback((next: Cart) => {
    cartRef.current = next;
    setCart(next);
  }, []);

  const load = useCallback(async () => {
    try {
      const [h, c] = await Promise.all([api<Home>("/customer/home"), api<Cart>("/customer/cart")]);
      setHome(h);
      applyCart(c);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, [applyCart]);

  useEffect(() => {
    load();
    return () => clearTimeout(noticeTimer.current);
  }, [load]);

  // Coming back to this tab (or app): pick up changes made in another tab or on another device.
  useEffect(() => {
    const refreshCart = async () => {
      if (document.visibilityState !== "visible") return;
      const id = seq.current; // a tap still in flight wins over this refresh
      try {
        const fresh = await api<Cart>("/customer/cart");
        if (id === seq.current) applyCart(fresh);
      } catch {
        /* offline for a moment: keep what is shown */
      }
    };
    document.addEventListener("visibilitychange", refreshCart);
    window.addEventListener("focus", refreshCart);
    return () => {
      document.removeEventListener("visibilitychange", refreshCart);
      window.removeEventListener("focus", refreshCart);
    };
  }, [applyCart]);

  const notify = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 4000);
  }, []);

  const setQty = useCallback(async (productId: number, qty: number) => {
    const product = home?.products.find((p) => p.id === productId);
    const fallback = product && {
      product_id: product.id, brand: product.brand, name: product.name, size: product.size, price: product.price,
      quantity: qty, line_total: 0, image_url: product.image_url, available: true,
    };
    const id = ++seq.current;
    applyCart(withQty(cartRef.current, productId, qty, fallback));
    try {
      const fresh = await api<Cart>(`/customer/cart/${productId}`, { method: "PUT", body: { quantity: qty } });
      if (id === seq.current) applyCart(fresh);
    } catch (e) {
      notify(errorText(e));
      if (id === seq.current) applyCart(await api<Cart>("/customer/cart").catch(() => cartRef.current));
    }
  }, [home, applyCart, notify]);

  const qtyOf = useCallback((productId: number) =>
    cart.lines.find((l) => l.product_id === productId)?.quantity ?? 0, [cart]);

  const placeOrder = useCallback(async () => {
    const order = await api<Order>("/customer/orders", { method: "POST" });
    seq.current++; // any cart update still in flight is now irrelevant
    applyCart({ ...EMPTY, balance: round(cartRef.current.balance - order.total) });
    setHome((h) => (h ? { ...h, last_order: order } : h));
    return order;
  }, [applyCart]);

  const cancelOrder = useCallback(async (orderId: number) => {
    const order = await api<Order>(`/customer/orders/${orderId}/cancel`, { method: "POST" });
    seq.current++;
    applyCart({ ...cartRef.current, balance: round(cartRef.current.balance + order.total) }); // the tokens are back
    setHome((h) => (h && h.last_order?.id === order.id ? { ...h, last_order: null } : h));
    return order;
  }, [applyCart]);

  const repeatOrder = useCallback(async (orderId: number) => {
    const r = await api<{ cart: Cart; skipped: string[] }>(`/customer/orders/${orderId}/repeat`, { method: "POST" });
    seq.current++;
    applyCart(r.cart);
    return r.skipped;
  }, [applyCart]);

  const changeMilkman = useCallback(async (milkmanId: number) => {
    await api("/customer/milkman", { body: { milkman_id: milkmanId } });
    setViewState(FRESH_VIEW); // the new shop has its own categories
    await load();
  }, [load]);

  const value = useMemo<Shop | null>(() => home && {
    home, cart, qtyOf, setQty,
    add: (id) => setQty(id, (cartRef.current.lines.find((l) => l.product_id === id)?.quantity ?? 0) + 1),
    remove: (id) => setQty(id, Math.max(0, (cartRef.current.lines.find((l) => l.product_id === id)?.quantity ?? 0) - 1)),
    removeAll: (id) => setQty(id, 0),
    placeOrder, cancelOrder, repeatOrder, changeMilkman, cartOpen,
    openCart: () => setCartOpen(true), closeCart: () => setCartOpen(false), notify, view, setView,
  }, [home, cart, qtyOf, setQty, placeOrder, cancelOrder, repeatOrder, changeMilkman, cartOpen, notify, view, setView]);

  if (!value) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        {loadError ? (
          <div>
            <p className="font-bold">We couldn&apos;t load your shop</p>
            <p className="mt-1 text-sm text-slate">{loadError}</p>
            <button type="button" onClick={load} className="btn btn-primary mt-4 px-6 py-2.5 text-sm">
              Try again
            </button>
          </div>
        ) : (
          <p className="text-sm text-slate">Loading your shop…</p>
        )}
      </div>
    );
  }

  return (
    <ShopContext.Provider value={value}>
      {children}
      {notice && (
        <div role="status" className="fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
          <p className="max-w-md rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-card">{notice}</p>
        </div>
      )}
    </ShopContext.Provider>
  );
}

export function useShop(): Shop {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used inside ShopProvider");
  return ctx;
}
