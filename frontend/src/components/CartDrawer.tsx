"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { useCutoff } from "@/lib/cutoff";
import { rupees } from "@/lib/format";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";
import { PacketArt } from "./PacketArt";
import { Stepper } from "./Stepper";

/** A circle and a tick that draw themselves when the order goes through. */
function PlacedCheck() {
  const ref = useRef<SVGSVGElement>(null);
  useGSAP(() => {
    const parts = gsap.utils.toArray<SVGElement>("circle, path", ref.current);
    gsap.set(parts, { strokeDasharray: 1 });
    if (!motionOk()) return gsap.set(parts, { strokeDashoffset: 0 });
    gsap.timeline()
      .fromTo(parts[0], { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut" })
      .fromTo(parts[1], { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.35, ease: "power2.out" }, "-=0.1");
  }, { scope: ref });
  return (
    <svg ref={ref} viewBox="0 0 52 52" className="mx-auto h-16 w-16" fill="none" stroke="currentColor"
      strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="26" cy="26" r="23" pathLength={1} />
      <path d="M15 27l8 8 14-16" pathLength={1} />
    </svg>
  );
}

/**
 * Bottom sheet on phones, side panel on larger screens. It slides in over 0.45s (expo.out) and leaves faster
 * and plainer, in 0.22s (power2.in). With reduced motion on it just appears and disappears.
 */
export function CartDrawer() {
  const { cart, home, cartOpen, closeCart, add, remove, removeAll, placeOrder, notify } = useShop();
  const milkman = home.milkman;
  const cutoff = useCutoff(milkman.cutoff, milkman.open);
  const [mounted, setMounted] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const backdrop = useRef<HTMLButtonElement>(null);
  const hasGone = cart.lines.some((l) => !l.available);
  const short = cart.balance < cart.total; // not enough tokens for this order

  useEffect(() => {
    if (cartOpen) setMounted(true);
    else setPlaced(false);
  }, [cartOpen]);

  useGSAP(() => {
    const p = panel.current;
    const b = backdrop.current;
    if (!p || !b) return;
    const desktop = window.matchMedia("(min-width: 768px)").matches;
    const off = desktop ? { xPercent: 100 } : { yPercent: 100 };
    const on = desktop ? { xPercent: 0 } : { yPercent: 0 };

    if (cartOpen) {
      if (!p.dataset.entered) {
        gsap.set(p, off);
        gsap.set(b, { opacity: 0 });
        p.dataset.entered = "1";
      }
      if (!motionOk()) {
        gsap.set(p, on);
        gsap.set(b, { opacity: 1 });
        return;
      }
      gsap.to(b, { opacity: 1, duration: 0.3, ease: "power1.out", overwrite: "auto" });
      gsap.to(p, { ...on, duration: 0.45, ease: "expo.out", overwrite: "auto" });
      gsap.fromTo(p.querySelectorAll("[data-cart-item]"), { y: 10, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.35, stagger: 0.04, delay: 0.15, ease: "expo.out", overwrite: "auto" });
    } else if (mounted) {
      const done = () => {
        delete p.dataset.entered;
        setMounted(false);
      };
      if (!motionOk()) return done();
      gsap.to(b, { opacity: 0, duration: 0.2, ease: "power1.in", overwrite: "auto" });
      gsap.to(p, { ...off, duration: 0.22, ease: "power2.in", overwrite: "auto", onComplete: done });
    }
  }, { dependencies: [mounted, cartOpen], scope: root });

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeCart();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mounted, closeCart]);

  if (!mounted) return null;

  const submit = async () => {
    setBusy(true);
    try {
      await placeOrder();
      setPlaced(true);
    } catch (e) {
      notify(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={root} className="fixed inset-0 z-50">
      <button ref={backdrop} type="button" aria-label="Close cart" onClick={closeCart}
        className="absolute inset-0 bg-black/50" />
      <section ref={panel} role="dialog" aria-modal="true" aria-label="Your cart"
        className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-sheet bg-white md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-sheet">
        <header className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Your cart</h2>
          <button type="button" onClick={closeCart} aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full bg-mist transition-colors hover:bg-line"><X className="h-5 w-5" /></button>
        </header>

        {placed ? (
          <div className="grid flex-1 place-items-center px-6 py-14 text-center">
            <div>
              <PlacedCheck />
              <h3 className="mt-5 font-display text-3xl font-semibold tracking-tight">Order placed</h3>
              <p className="mt-1 text-sm text-slate">Your milk arrives tomorrow morning from {milkman.shop_name}.</p>
              <button type="button" onClick={closeCart} className="btn btn-primary mt-6 px-8 py-3 text-sm">Done</button>
            </div>
          </div>
        ) : cart.lines.length === 0 ? (
          <div className="grid flex-1 place-items-center px-6 py-14 text-center">
            <div>
              <p className="font-display text-2xl font-semibold">Your cart is empty</p>
              <p className="mt-1 text-sm text-slate">Add some milk for tomorrow morning.</p>
              <button type="button" onClick={closeCart} className="btn btn-primary mt-6 px-8 py-3 text-sm">Browse packets</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-4">
              <p data-cart-item className="mb-3 rounded-full bg-mist px-4 py-2 text-xs font-semibold">
                Delivery tomorrow morning · {milkman.shop_name}
              </p>
              <ul className="divide-y divide-line">
                {cart.lines.map((l) => (
                  <li key={l.product_id} data-cart-item className={`flex items-center gap-3 py-3 ${l.available ? "" : "opacity-60"}`}>
                    <div className="grid h-16 w-16 shrink-0 place-items-center rounded-[14px] bg-mist">
                      <PacketArt product={l} className="h-12 w-12" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{l.brand} {l.name}</p>
                      <p className="text-xs text-slate">
                        {l.size} · {l.available ? rupees(l.price) : "no longer sold"}
                      </p>
                      <div className="mt-2 flex items-center gap-3">
                        {l.available && (
                          <Stepper size="sm" qty={l.quantity} onAdd={() => add(l.product_id)}
                            onRemove={() => remove(l.product_id)} />
                        )}
                        <button type="button" onClick={() => removeAll(l.product_id)}
                          aria-label={`Remove ${l.name}`} className="text-slate transition-colors hover:text-ink">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm font-bold tabular-nums">{l.available ? rupees(l.line_total) : "—"}</p>
                  </li>
                ))}
              </ul>
            </div>

            <footer className="pb-safe border-t border-line px-6 py-5">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-slate">Your tokens</dt><dd className="tabular-nums">{rupees(cart.balance)}</dd></div>
                <div className="flex justify-between border-t border-line pt-2.5 text-lg font-extrabold">
                  <dt>Total</dt><dd className="tabular-nums">{rupees(cart.total)}</dd>
                </div>
              </dl>
              {short && (
                <p className="mt-2 text-xs font-semibold">
                  You need {rupees(Math.round((cart.total - cart.balance) * 100) / 100)} more tokens to place this order.
                </p>
              )}
              {hasGone && <p className="mt-2 text-xs font-semibold">Remove the packets that are no longer sold to continue.</p>}
              {short && cutoff.open ? (
                <Link href="/wallet" onClick={closeCart} className="btn btn-primary mt-4 block w-full py-3.5 text-center text-sm">
                  Add tokens
                </Link>
              ) : (
                <button type="button" onClick={submit} disabled={!cutoff.open || busy || hasGone || cart.item_count === 0}
                  className="btn btn-primary mt-4 w-full py-3.5 text-sm">
                  {!cutoff.open ? `Ordering closed at ${cutoff.label}` : busy ? "Placing order…" : "Place order for tomorrow"}
                </button>
              )}
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
