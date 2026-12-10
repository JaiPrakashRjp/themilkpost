"use client";

import { ArrowLeft, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PacketArt } from "@/components/PacketArt";
import { ErrorNote, Loading, Stat, StatusChip } from "@/components/ui";
import { fmtDate, rupees } from "@/lib/format";
import type { Order } from "@/lib/types";
import { useApi } from "@/lib/useApi";

type History = {
  customer: {
    id: number; name: string; phone: string; address: string | null; route: string | null; balance: number;
    orders: number; daily: string | null; daily_status: "active" | "paused" | null;
  };
  tokens_used: number;
  orders: Order[];
};

export default function CustomerHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const data = useApi<History>(`/milkman/customers/${id}/history`, { live: true });
  const h = data.data;
  const c = h?.customer;

  return (
    <>
      <Link href="/milkman/customers" className="inline-flex items-center gap-1.5 text-sm font-bold">
        <ArrowLeft className="h-4 w-4" /> Customers
      </Link>

      {data.loading && !h && <Loading />}
      {data.error && <div className="mt-4"><ErrorNote message={data.error} onRetry={data.reload} /></div>}

      {h && c && (
        <>
          <div className="mt-3">
            <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">{c.name}</h1>
            <a href={`tel:+91${c.phone}`} className="mt-1 inline-flex items-center gap-1 text-sm text-slate">
              <Phone className="h-3.5 w-3.5" /> {c.phone}
            </a>
            {(c.address || c.route) && (
              <p className="mt-0.5 flex items-start gap-1 text-sm text-slate">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{[c.route, c.address].filter(Boolean).join(" · ")}</span>
              </p>
            )}
            {c.daily && (
              <p className="mt-2 inline-block rounded-lg bg-mist px-3 py-2 text-xs">
                <span className="font-bold">Daily supply{c.daily_status === "paused" ? " (paused)" : ""}:</span> {c.daily}
              </p>
            )}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3">
            <Stat label="Tokens used" value={rupees(h.tokens_used)} />
            <Stat label="Tokens left" value={rupees(c.balance)} />
            <Stat label="Orders" value={c.orders} />
          </div>

          <h2 className="mt-8 font-display text-2xl font-semibold tracking-tight">Previous orders</h2>
          {h.orders.length === 0 ? (
            <p className="py-14 text-center text-sm text-slate">No orders yet.</p>
          ) : (
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {h.orders.map((o) => (
                <li key={o.id} className={`rounded-card border border-line p-4 ${o.status === "cancelled" ? "opacity-60" : ""}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-display text-lg font-semibold">{fmtDate(o.delivery_date)}</p>
                      <p className="text-xs text-slate">Order #{o.id}</p>
                    </div>
                    <span className="flex items-center gap-2">
                      {o.daily && <span className="rounded-full bg-mist px-2.5 py-1 text-[11px] font-bold">Daily supply</span>}
                      <StatusChip status={o.status} />
                    </span>
                  </div>
                  <ul className="mt-3 space-y-2 text-sm">
                    {o.lines.map((l) => (
                      <li key={l.product_id} className="flex items-center gap-3">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-mist p-1">
                          <PacketArt product={l} className={`h-full w-full ${l.image_url ? "mix-blend-multiply" : ""}`} />
                        </span>
                        <span className="min-w-0 flex-1 leading-snug">
                          <span className="block font-semibold">{l.name}</span>
                          <span className="block text-xs text-slate">{l.size} · {rupees(l.unit_price)} each</span>
                        </span>
                        <span className="font-bold tabular-nums">× {l.quantity}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 border-t border-line pt-3 text-right text-base font-extrabold tabular-nums">
                    {o.status === "cancelled" ? <span className="text-xs font-semibold text-slate">Cancelled · </span> : null}
                    {rupees(o.total)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
