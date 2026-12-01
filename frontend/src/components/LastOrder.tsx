"use client";

import { RotateCcw } from "lucide-react";
import { errorText } from "@/lib/api";
import { useCutoff } from "@/lib/cutoff";
import { fmtDate, rupees } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { Order } from "@/lib/types";
import { PacketArt } from "./PacketArt";

/**
 * The customer's last order, shown as the packets they bought, with a one-tap Repeat.
 * Repeat puts the packets that are still sold back in the cart at today's prices.
 */
export function LastOrder({ order }: { order: Order }) {
  const { home, repeatOrder, openCart, notify } = useShop();
  const cutoff = useCutoff(home.milkman.cutoff, home.milkman.open);
  const nothingToRepeat = order.current_total === null;
  const items = order.lines.reduce((n, l) => n + l.quantity, 0);

  const repeat = async () => {
    try {
      const skipped = await repeatOrder(order.id);
      if (skipped.length) notify(`Not added, no longer sold: ${skipped.join(", ")}`);
      openCart();
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <section className="rounded-card border border-line p-4 md:p-5" aria-label="Your last order">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate">
            <RotateCcw className="h-3.5 w-3.5" /> Your last order · {fmtDate(order.delivery_date)}
          </p>

          <ul className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1 pt-2">
            {order.lines.map((l) => {
              const gone = l.current_price === null;
              return (
                <li key={l.product_id} className="relative shrink-0"
                  title={gone ? `${l.brand} ${l.name} ${l.size} is no longer sold` : `${l.brand} ${l.name} ${l.size}`}>
                  <div className={`grid h-[88px] w-[88px] place-items-center rounded-[18px] bg-mist p-2 ${gone ? "opacity-40 grayscale" : ""}`}>
                    <PacketArt product={l} className={`h-full w-full ${l.image_url ? "mix-blend-multiply" : ""}`} />
                  </div>
                  <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-white">
                    {l.quantity}
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="mt-2 line-clamp-2 text-sm font-semibold">
            {order.lines.map((l) => `${l.quantity} × ${l.name} ${l.size}`).join(" · ")}
          </p>
        </div>

        <div className="flex w-full items-center justify-between gap-4 md:w-auto md:justify-end">
          <div className="md:text-right">
            <p className="text-xl font-extrabold tabular-nums">
              {order.current_total !== null ? rupees(order.current_total) : "—"}
            </p>
            <p className="text-xs text-slate">
              {nothingToRepeat
                ? "No longer sold"
                : order.unavailable > 0
                  ? `at today's prices · ${order.unavailable} no longer sold`
                  : `${items} ${items === 1 ? "item" : "items"} at today's prices`}
            </p>
          </div>
          <button type="button" onClick={repeat} disabled={!cutoff.open || nothingToRepeat}
            className="btn btn-primary shrink-0 px-7 py-3 text-sm">
            Repeat
          </button>
        </div>
      </div>
    </section>
  );
}
