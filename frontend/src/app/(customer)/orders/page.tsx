"use client";

import { useMemo, useState } from "react";
import { MonthCalendar, thisMonth, type DayMark } from "@/components/MonthCalendar";
import { Shell } from "@/components/Shell";
import { Stagger } from "@/components/Stagger";
import { ErrorNote, Loading, PageTitle, StatusChip } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useCutoff } from "@/lib/cutoff";
import { fmtDate, rupees } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { Order } from "@/lib/types";
import { useApi } from "@/lib/useApi";

type Calendar = {
  month: string; delivered_days: number; missed_days: number; spent: number;
  days: { date: string; status: DayMark["status"]; orders: number; total: number;
    lines: { brand: string; name: string; size: string; quantity: number }[] }[];
};

export default function OrdersPage() {
  const { home, repeatOrder, cancelOrder, openCart, notify, view, setView } = useShop();
  const cutoff = useCutoff(home.milkman.cutoff, home.milkman.open);
  const orders = useApi<Order[]>("/customer/orders", { live: true });
  const month = view.month ?? thisMonth();
  const setMonth = (m: string) => setView({ month: m });
  const [picked, setPicked] = useState<string | null>(null);
  const calendar = useApi<Calendar>(`/customer/calendar?month=${month}`, { live: true });
  const marks = useMemo(() => Object.fromEntries(
    (calendar.data?.days ?? []).map((d) => [d.date, { status: d.status } satisfies DayMark])), [calendar.data]);
  const day = calendar.data?.days.find((d) => d.date === picked);

  const repeat = async (id: number) => {
    try {
      const skipped = await repeatOrder(id);
      if (skipped.length) notify(`Not added, no longer sold: ${skipped.join(", ")}`);
      openCart();
    } catch (e) {
      notify(errorText(e));
    }
  };

  const cancel = async (id: number) => {
    if (!window.confirm("Cancel this order? Your tokens will be returned.")) return;
    try {
      const o = await cancelOrder(id);
      notify(`Order cancelled. ₹${o.total.toLocaleString("en-IN", { minimumFractionDigits: 2 })} returned to your tokens.`);
      orders.reload();
      calendar.reload();
    } catch (e) {
      notify(errorText(e));
      orders.reload(); // it may have just passed the cutoff, so show the true state
    }
  };

  return (
    <Shell>
      <PageTitle sub="Which days your milk came, and everything you have ordered.">My orders</PageTitle>

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        <MonthCalendar month={month} marks={marks} selected={picked}
          onMonth={(m) => { setMonth(m); setPicked(null); }} onSelect={setPicked} />
        <section className="rounded-card border border-line p-5" aria-live="polite">
          {calendar.error ? (
            <ErrorNote message={calendar.error} onRetry={calendar.reload} />
          ) : picked ? (
            <>
              <p className="font-display text-xl font-semibold">{fmtDate(picked)}</p>
              {day ? (
                <>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate">
                    {day.status === "delivered" ? "Delivered" : day.status === "missed" ? "Missed, tokens returned" : "Coming up"}
                  </p>
                  {day.lines.length > 0 && (
                    <ul className="mt-3 space-y-1 text-sm">
                      {day.lines.map((l, i) => (
                        <li key={i}>{l.quantity} × {l.brand} {l.name} <span className="text-slate">({l.size})</span></li>
                      ))}
                    </ul>
                  )}
                  {day.status !== "missed" && <p className="mt-3 text-lg font-extrabold tabular-nums">{rupees(day.total)}</p>}
                </>
              ) : (
                <p className="mt-2 text-sm text-slate">No milk was ordered for this day.</p>
              )}
            </>
          ) : (
            <>
              <p className="font-display text-xl font-semibold">This month</p>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
                <div><dd className="text-2xl font-extrabold tabular-nums">{calendar.data?.delivered_days ?? 0}</dd><dt className="text-xs text-slate">days delivered</dt></div>
                <div><dd className="text-2xl font-extrabold tabular-nums">{calendar.data?.missed_days ?? 0}</dd><dt className="text-xs text-slate">days missed</dt></div>
                <div><dd className="text-2xl font-extrabold tabular-nums">{rupees(calendar.data?.spent ?? 0)}</dd><dt className="text-xs text-slate">tokens used</dt></div>
              </dl>
              <p className="mt-4 text-xs text-slate">Tap a day to see what came.</p>
            </>
          )}
        </section>
      </div>

      <h2 className="mt-8 font-display text-2xl font-semibold tracking-tight">All orders</h2>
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
                <span className="flex items-center gap-2">
                  {o.daily && <span className="rounded-full bg-mist px-2.5 py-1 text-[11px] font-bold">Daily supply</span>}
                  <StatusChip status={o.status} />
                </span>
              </div>
              <ul className="mt-4 space-y-1.5 text-sm">
                {o.lines.map((l) => (
                  <li key={l.product_id} className="flex justify-between gap-3">
                    <span>{l.quantity} × {l.brand} {l.name} <span className="text-slate">({l.size})</span></span>
                    <span className="tabular-nums">{rupees(l.quantity * l.unit_price)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                <div>
                  <p className="text-lg font-extrabold tabular-nums">{rupees(o.total)}</p>
                  {o.unavailable === 0 && o.current_total !== null && o.current_total !== o.total && (
                    <p className="text-xs text-slate tabular-nums">Today: {rupees(o.current_total)}</p>
                  )}
                </div>
                <span className="flex items-center gap-2">
                  {o.can_cancel && (
                    <button type="button" onClick={() => cancel(o.id)}
                      className="rounded-full border-2 border-ink px-4 py-[7px] text-xs font-bold transition-colors hover:bg-ink hover:text-white">
                      Cancel order
                    </button>
                  )}
                  <button type="button" disabled={!cutoff.open} onClick={() => repeat(o.id)}
                    className="btn btn-primary px-5 py-2 text-xs">
                    Order again
                  </button>
                </span>
              </div>
            </li>
          ))}
        </Stagger>
      )}
    </Shell>
  );
}
