"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PacketArt } from "@/components/PacketArt";
import { Shell } from "@/components/Shell";
import { Stepper } from "@/components/Stepper";
import { ErrorNote, Loading, PageTitle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useCutoff } from "@/lib/cutoff";
import { fmtDate, istDate, rupees } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { Daily } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const MAX = 50;
const REASONS = ["Travelling", "Not needed right now", "Too many packets", "Price is too high"];
const OTHER = "Other";

export default function DailyPage() {
  const { home, notify } = useShop();
  const cutoff = useCutoff(home.milkman.cutoff, home.milkman.open);
  const daily = useApi<Daily>("/customer/daily");
  const d = daily.data;

  const [qty, setQty] = useState<Record<number, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pausing, setPausing] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState("");

  // Start the picker from what the daily supply already has.
  useEffect(() => {
    if (!d || loaded) return;
    setQty(Object.fromEntries(d.items.filter((i) => i.available).map((i) => [i.product_id, i.quantity])));
    setLoaded(true);
  }, [d, loaded]);

  const chosen = useMemo(() => home.products.filter((p) => (qty[p.id] ?? 0) > 0), [home.products, qty]);
  const perDay = chosen.reduce((n, p) => n + p.price * (qty[p.id] ?? 0), 0);
  const bump = (id: number, by: number) =>
    setQty((q) => ({ ...q, [id]: Math.min(MAX, Math.max(0, (q[id] ?? 0) + by)) }));

  const run = async (fn: () => Promise<Daily>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      daily.setData(await fn());
      notify(done);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(() => api<Daily>("/customer/daily", {
    method: "PUT", body: { items: chosen.map((p) => ({ product_id: p.id, quantity: qty[p.id] })) },
  }), "Daily supply saved");

  const pause = async () => {
    const why = reason === OTHER ? other.trim() : reason;
    if (await run(() => api<Daily>("/customer/daily/pause", { body: { reason: why } }), "Daily supply paused")) setPausing(false);
  };
  const resume = () => run(() => api<Daily>("/customer/daily/resume", { method: "POST" }), "Daily supply is back on");

  const firstDay = istDate(cutoff.open ? 1 : 2);
  const paused = d?.status === "paused";

  return (
    <Shell>
      <PageTitle sub="The same packets, every morning, paid from your tokens. Change or pause it any time.">Daily supply</PageTitle>
      {daily.loading && !d && <Loading />}
      {daily.error && <div className="mt-4"><ErrorNote message={daily.error} onRetry={daily.reload} /></div>}

      {d && (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
          <section className="rounded-card border border-line p-5 md:p-6" aria-label="Choose your daily packets">
            <h2 className="font-display text-2xl font-semibold tracking-tight">Your packets</h2>
            <p className="text-sm text-slate">
              {d.exists && d.next_date ? `Changes count from ${fmtDate(d.next_date)}.` :
                `Your first daily delivery is ${fmtDate(firstDay)}.`}
              {" "}Anything you add to your cart on top comes with it.
            </p>

            <ul className="mt-3 divide-y divide-line">
              {home.products.map((p) => {
                const n = qty[p.id] ?? 0;
                return (
                  <li key={p.id} className="flex items-center gap-3 py-3">
                    <div className="grid h-14 w-14 shrink-0 place-items-center rounded-[14px] bg-mist">
                      <PacketArt product={p} className="h-11 w-11" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{p.brand} {p.name}</p>
                      <p className="text-xs text-slate">{p.size} · {rupees(p.price)}</p>
                    </div>
                    {n === 0 ? (
                      <button type="button" onClick={() => bump(p.id, 1)}
                        className="rounded-full border-2 border-ink px-5 py-1.5 text-xs font-extrabold">Add</button>
                    ) : (
                      <Stepper size="sm" qty={n} onAdd={() => bump(p.id, 1)} onRemove={() => bump(p.id, -1)} />
                    )}
                  </li>
                );
              })}
            </ul>

            {error && <p role="alert" className="mt-3 text-sm font-bold">{error}</p>}
            <button type="button" onClick={save} disabled={busy || chosen.length === 0} className="btn btn-primary mt-4 w-full py-3.5 text-sm">
              {busy ? "Saving…" : chosen.length === 0 ? "Choose at least one packet" :
                `${d.exists ? "Save changes" : "Start daily supply"} · ${rupees(perDay)} a day`}
            </button>
          </section>

          <div className="space-y-5">
            {d.exists && (
              <section className="rounded-card border border-line p-5 md:p-6" aria-label="Pause or resume">
                <h2 className="font-display text-2xl font-semibold tracking-tight">{paused ? "Paused" : "Pause it"}</h2>
                {paused ? (
                  <>
                    <p className="mt-1 text-sm text-slate">Reason: {d.pause_reason}. Nothing is ordered or taken from your tokens while it is paused.</p>
                    <button type="button" onClick={resume} disabled={busy} className="btn btn-primary mt-4 w-full py-3 text-sm">Resume daily supply</button>
                  </>
                ) : pausing ? (
                  <fieldset className="mt-2">
                    <legend className="text-sm text-slate">Why are you pausing?</legend>
                    <div className="mt-2 space-y-2" role="radiogroup">
                      {[...REASONS, OTHER].map((r) => (
                        <label key={r} className={`flex cursor-pointer items-center gap-3 rounded-[12px] border-2 px-4 py-2.5 text-sm font-semibold ${
                          reason === r ? "border-ink" : "border-line"}`}>
                          <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-black" />
                          {r}
                        </label>
                      ))}
                    </div>
                    {reason === OTHER && (
                      <input aria-label="Your reason" value={other} maxLength={200} placeholder="Tell us why"
                        onChange={(e) => setOther(e.target.value)}
                        className="mt-2 w-full rounded-[12px] border-2 border-line px-4 py-2.5 text-sm outline-none focus:border-ink" />
                    )}
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={pause} disabled={busy || (reason === OTHER && other.trim().length < 2)}
                        className="btn btn-primary flex-1 py-3 text-sm">Pause daily supply</button>
                      <button type="button" onClick={() => setPausing(false)} className="px-4 text-sm font-bold text-slate">Cancel</button>
                    </div>
                  </fieldset>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-slate">
                      Going away or do not need it? Pause before {home.milkman.cutoff_label} to stop tomorrow&apos;s delivery. Resume whenever you like.
                    </p>
                    <button type="button" onClick={() => setPausing(true)} className="mt-4 w-full rounded-full border-2 border-ink py-3 text-sm font-bold">
                      Pause daily supply
                    </button>
                  </>
                )}
              </section>
            )}

            <section className="rounded-card bg-mist p-5 text-sm">
              <p className="font-bold">How it works</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate">
                <li>Each day, when ordering closes at {home.milkman.cutoff_label}, we order your packets and use the tokens.</li>
                <li>If you do not have enough tokens that day, we skip it and tell you. It carries on once you add money.</li>
                <li>Your own orders from the shop work as always and arrive with your daily milk.</li>
              </ul>
              <Link href="/wallet" className="mt-3 inline-block font-bold underline">Check your tokens</Link>
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}
