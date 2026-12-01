"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";
import { rupees } from "@/lib/format";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";
import type { Product } from "@/lib/types";
import { PacketArt } from "./PacketArt";
import { Stepper } from "./Stepper";

/**
 * A tall tile with the packet as the hero. The pictures come on a white background, so they are blended
 * into the tile (multiply) and the white disc behind them gives the packet a focal point. On a mouse, the
 * packet lifts a little on hover.
 */
export function ProductCard({ product, orderingOpen }: { product: Product; orderingOpen: boolean }) {
  const { qtyOf, add, remove } = useShop();
  const qty = qtyOf(product.id);
  const stepper = useRef<HTMLDivElement>(null);
  const before = useRef(qty);

  // Add turns into the stepper with a small pop (0.25s, never from zero size).
  useEffect(() => {
    if (before.current === 0 && qty > 0 && stepper.current && motionOk()) {
      gsap.fromTo(stepper.current, { scale: 0.9 }, { scale: 1, duration: 0.25, ease: "back.out(1.7)" });
    }
    before.current = qty;
  }, [qty]);

  return (
    <article className="group flex flex-col">
      <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-mist">
        <span aria-hidden className="absolute left-1/2 top-[47%] aspect-square w-[84%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
        <div className="absolute inset-0 grid place-items-center px-[5%] pb-[20%] pt-[10%]">
          <PacketArt product={product}
            className={`h-full w-full transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-[1.05] ${
              product.image_url ? "mix-blend-multiply" : ""}`} />
        </div>

        <span className="absolute left-3 top-3 rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold leading-none text-white">
          {product.size}
        </span>

        <div className="absolute bottom-3 right-3">
          {qty > 0 ? (
            <div ref={stepper}>
              <Stepper qty={qty} onAdd={() => add(product.id)} onRemove={() => remove(product.id)} />
            </div>
          ) : (
            <button type="button" disabled={!orderingOpen} onClick={() => add(product.id)}
              className="btn btn-ghost h-10 px-6 text-sm shadow-sm">
              {orderingOpen ? "Add" : "Closed"}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 px-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate">{product.brand}</p>
        <h3 className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug">{product.name}</h3>
        <p className="mt-1 text-xl font-extrabold tabular-nums">{rupees(product.price)}</p>
      </div>
    </article>
  );
}
