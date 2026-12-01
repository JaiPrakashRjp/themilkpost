"use client";

import { Shell } from "@/components/Shell";
import { Stagger } from "@/components/Stagger";
import { ErrorNote, Loading, PageTitle, StatusChip } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useCutoff } from "@/lib/cutoff";
import { fmtDate, rupees } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { Order } from "@/lib/types";
import { useApi } from "@/lib/useApi";

export default function OrdersPage() {
  const { home, repeatOrder, openCart, notify } = useShop();
  const cutoff = useCutoff(home.milkman.cutoff, home.milkman.open);
  const orders = useApi<Order[]>("/customer/orders");

  const repeat = async (id: number) => {
    try {
      const skipped = await repeatOrder(id);
      if (skipped.length) notify(`Not added, no longer sold: ${skipped.join(", ")}`);
      openCart();
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <Shell>
      <PageTitle sub="Everything you have ordered, newest first.">My orders</PageTitle>
      {orders.loading && !orders.data && <Loading />}
      {orders.error && <div className="mt-4"><ErrorNote message={orders.error} onRetry={orders.reload} /></div>}
      {orders.data?.length === 0 && (
        <p className="py-20 text-center text-sm text-slate">No orders yet. Your orders will show up here.</p>
      )}

      {orders.data && orders.data.length > 0 && (
        <Stagger as="ul" className="mt-5 grid gap-3 md:grid-cols-2">
          {orders.data.map((o) => (
            <li key={o.id} className="rounded-card border border-line p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-display text-xl font-semibold">Delivery {fmtDate(o.delivery_date)}</p>
                  <p className="text-xs text-slate">Order #{o.id}</p>
                </div>
                <StatusChip status={o.status} />
              </div>
              <ul className="mt-4 space-y-1.5 text-sm">
                {o.lines.map((l) => (
                  <li key={l.product_id} className="flex justify-between gap-3">
                    <span>{l.quantity} × {l.brand} {l.name} <span className="text-slate">({l.size})</span></span>
                    <span className="tabular-nums">{rupees(l.quantity * l.unit_price)}</span>
                  </li>
                ))}
                <li className="flex justify-between text-slate"><span>Platform fee</span><span className="tabular-nums">{rupees(o.platform_fee)}</span></li>
              </ul>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                <div>
                  <p className="text-lg font-extrabold tabular-nums">{rupees(o.total)}</p>
                  {o.unavailable === 0 && o.current_total !== null && o.current_total !== o.items_total && (
                    <p className="text-xs text-slate tabular-nums">Today: {rupees(o.current_total)}</p>
                  )}
                </div>
                <button type="button" disabled={!cutoff.open} onClick={() => repeat(o.id)}
                  className="btn btn-primary px-5 py-2 text-xs">
                  Order again
                </button>
              </div>
            </li>
          ))}
        </Stagger>
      )}
    </Shell>
  );
}
