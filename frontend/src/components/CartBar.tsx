"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ChevronRight, ShoppingBag } from "lucide-react";
import { useRef } from "react";
import { rupees } from "@/lib/format";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";

function Bar() {
  const { cart, openCart } = useShop();
  const ref = useRef<HTMLDivElement>(null);

  // Slides up the first time something is added (0.35s).
  useGSAP(() => {
    if (motionOk()) gsap.from(ref.current, { y: 32, opacity: 0, duration: 0.35, ease: "expo.out" });
  }, { scope: ref });

  return (
    <div ref={ref} className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 px-4 md:hidden">
      <button type="button" onClick={openCart}
        className="mx-auto flex w-full max-w-md items-center justify-between rounded-full bg-ink py-3 pl-5 pr-4 text-white shadow-card active:scale-[0.98]">
        <span className="flex items-center gap-3">
          <ShoppingBag className="h-5 w-5" />
          <span className="text-left">
            <span className="block text-xs text-white/70">
              {cart.item_count} {cart.item_count === 1 ? "item" : "items"}
            </span>
            <span className="block text-sm font-bold tabular-nums">{rupees(cart.total)}</span>
          </span>
        </span>
        <span className="flex items-center gap-1 text-sm font-bold">View cart <ChevronRight className="h-4 w-4" /></span>
      </button>
    </div>
  );
}

/** Zepto-style floating bar on phones: appears once something is in the cart. */
export function CartBar() {
  const { cart } = useShop();
  return cart.item_count > 0 ? <Bar /> : null;
}
