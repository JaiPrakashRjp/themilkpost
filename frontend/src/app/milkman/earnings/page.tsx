"use client";

import { useMemo, useState } from "react";
import { MonthCalendar, thisMonth, type DayMark } from "@/components/MonthCalendar";
import { ErrorNote, Loading, Stat } from "@/components/ui";
import { fmtDate, rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Day = {
  date: string; delivered: number; missed: number; pending: number; sales: number; pending_sales: number;
  profit: number | null;
};
type Month = {
  month: string; days: Day[]; delivered: number; missed: number; sales: number; pending_sales: number;
  profit: number | null; profit_covers_all: boolean; tokens_received: number;
};

const short = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export default function EarningsPage() {
  const [month, setMonth] = useState(thisMonth);
  const [picked, setPicked] = useState<string | null>(null);
  const data = useApi<Month>(`/milkman/calendar?month=${month}`);
  const d = data.data;

  const marks = useMemo(() => Object.fromEntries((d?.days ?? []).map((x): [string, DayMark] => [
    x.date,
    x.delivered > 0 ? { status: "delivered", note: short(x.sales) } :
    x.pending > 0 ? { status: "placed", note: short(x.pending_sales) } : { status: "missed" },
  ])), [d]);
  const day = d?.days.find((x) => x.date === picked);

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Earnings</h1>
      <p className="text-sm text-slate">Sales from delivered orders, day by day and for the month.</p>
      {data.loading && !d && <Loading />}
      {data.error && <div className="mt-4"><ErrorNote message={data.error} onRetry={data.reload} /></div>}

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        <MonthCalendar month={month} marks={marks} selected={picked}
          onMonth={(m) => { setMonth(m); setPicked(null); }} onSelect={setPicked} />

        <div className="space-y-4">
          {picked ? (
            <section className="rounded-card border border-line p-5" aria-live="polite">
              <p className="font-display text-xl font-semibold">{fmtDate(picked)}</p>
              {day ? (
                <dl className="mt-3 grid grid-cols-2 gap-3">
                  <Stat label="Sales" value={rupees(day.sales)} />
                  <Stat label="Profit" value={day.profit === null ? "—" : rupees(day.profit)} />
                  <Stat label="Delivered" value={day.delivered} />
                  <Stat label="Missed" value={day.missed} />
                  {day.pending > 0 && <Stat label="Still to deliver" value={`${day.pending} · ${rupees(day.pending_sales)}`} />}
                </dl>
              ) : (
                <p className="mt-2 text-sm text-slate">No orders on this day.</p>
              )}
            </section>
          ) : (
            <section className="rounded-card border border-line p-5">
              <p className="font-display text-xl font-semibold">This month</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Stat label="Sales" value={rupees(d?.sales ?? 0)} />
                <Stat label="Profit" value={d?.profit == null ? "—" : rupees(d.profit)} />
                <Stat label="Orders delivered" value={d?.delivered ?? 0} />
                <Stat label="Orders missed" value={d?.missed ?? 0} />
                <Stat label="Still to deliver" value={rupees(d?.pending_sales ?? 0)} />
                <Stat label="Tokens received" value={rupees(d?.tokens_received ?? 0)} />
              </div>
              <p className="mt-4 text-xs text-slate">Tap a day to see just that day.</p>
            </section>
          )}

          {d && d.profit === null && d.sales > 0 && (
            <p className="rounded-card bg-mist p-4 text-sm">
              Profit needs what each packet costs you. Enter it in the Cost box on the Packets page. It counts for
              orders placed after you enter it.
            </p>
          )}
          {d && d.profit !== null && !d.profit_covers_all && (
            <p className="rounded-card bg-mist p-4 text-sm">
              Profit counts only the packets you have entered a cost for. Add the rest on the Packets page.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
