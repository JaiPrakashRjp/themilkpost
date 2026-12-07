"use client";

import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "@/lib/api";
import { fmtDate, rupees } from "@/lib/format";
import type { Daily } from "@/lib/types";
import { useApi } from "@/lib/useApi";

/** The daily supply, at the top of the customer's home: what comes every day, and how to change or pause it. */
export function DailyCard() {
  const daily = useApi<Daily>("/customer/daily");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = daily.data;
  if (!d) return <span hidden />;

  const resume = async () => {
    setBusy(true);
    setError(null);
    try {
      daily.setData(await api<Daily>("/customer/daily/resume", { method: "POST" }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!d.exists) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line p-5" aria-label="Daily supply">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mist"><CalendarClock className="h-5 w-5" /></span>
          <div>
            <p className="font-display text-xl font-semibold leading-tight">Daily supply</p>
            <p className="text-sm text-slate">Pick your packets once and they come every morning. Pause any time.</p>
          </div>
        </div>
        <Link href="/daily" className="btn btn-primary px-6 py-2.5 text-sm">Set up daily supply</Link>
      </section>
    );
  }

  const paused = d.status === "paused";
  return (
    <section className="rounded-card border-2 border-ink p-5" aria-label="Daily supply">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-white"><CalendarClock className="h-5 w-5" /></span>
          <div>
            <p className="font-display text-xl font-semibold leading-tight">Daily supply</p>
            <p className="text-xs font-bold uppercase tracking-wide text-slate">
              {paused ? "Paused" : d.next_date ? `Next delivery ${fmtDate(d.next_date)}` : "On"}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {paused ? (
            <button type="button" onClick={resume} disabled={busy} className="btn btn-primary px-5 py-2 text-xs">
              {busy ? "Resuming…" : "Resume"}
            </button>
          ) : (
            <Link href="/daily" className="btn btn-primary px-5 py-2 text-xs">Edit or pause</Link>
          )}
        </div>
      </div>

      <ul className="mt-3 space-y-0.5 text-sm">
        {d.items.map((i) => (
          <li key={i.product_id} className={i.available ? "" : "text-slate line-through"}>
            {i.quantity} × {i.brand} {i.name} <span className="text-slate">({i.size})</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate">
        {rupees(d.per_day)} a day from your tokens.
        {paused ? ` Paused${d.pause_reason ? `: ${d.pause_reason}` : ""}.` : " Add anything extra to your cart and it comes with your daily milk."}
        {paused && <Link href="/daily" className="ml-1 font-bold text-ink underline">Edit</Link>}
      </p>

      {d.skip_note && (
        <p role="status" className="mt-3 rounded-lg bg-mist px-3 py-2 text-xs font-semibold">
          {d.skip_note}{" "}
          <Link href="/wallet" className="font-extrabold underline">Add money</Link>
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-bold">{error}</p>}
    </section>
  );
}
