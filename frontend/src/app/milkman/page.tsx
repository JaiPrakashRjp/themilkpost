"use client";

import { MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PacketArt } from "@/components/PacketArt";
import { Card, ErrorNote, Loading, Stat, StatusChip, btnGhost, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate, istDate, rupees } from "@/lib/format";
import type { OrderStatus } from "@/lib/types";
import { useApi } from "@/lib/useApi";

type Line = { brand: string; name: string; size: string; quantity: number; image_url: string | null };
type StopOrder = { id: number; status: OrderStatus; daily: boolean; items_total: number; lines: Line[] };
type Stop = {
  customer_id: number; name: string; phone: string; address: string | null; route: string | null;
  orders: StopOrder[];
};
type Deliveries = {
  date: string; ordering_open: boolean; stops: Stop[];
  packets: { product_id: number; brand: string; name: string; size: string; quantity: number; image_url: string | null }[];
  total_orders: number; total_packets: number; items_total: number;
};

/** A small packet picture on a soft tile. The tile is white, so it stands out on the grey rows. */
function Thumb({ packet, size }: { packet: Line; size: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-[12px] p-1.5 ${size} bg-white`}>
      <PacketArt product={packet} className={`h-full w-full ${packet.image_url ? "mix-blend-multiply" : ""}`} />
    </span>
  );
}

export default function DeliveriesPage() {
  const [day, setDay] = useState(istDate(1));
  const data = useApi<Deliveries>(`/milkman/deliveries?day=${day}`, { live: true });
  const [actionError, setActionError] = useState<string | null>(null);
  const payments = useApi<{ status: string }[]>("/milkman/payments", { live: true });
  const waiting = payments.data?.filter((p) => p.status === "pending").length ?? 0;

  const mark = async (path: string, body: unknown, method = "POST") => {
    setActionError(null);
    try {
      await api(path, { method, body });
      data.reload();
    } catch (e) {
      setActionError(errorText(e));
    }
  };

  const d = data.data;
  const preset = (offset: number) => `rounded-lg px-3 py-2 text-sm font-semibold ${
    day === istDate(offset) ? "bg-ink text-white" : "bg-mist"}`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Deliveries</h1>
          <p className="text-sm text-slate">{fmtDate(day)}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={preset(0)} onClick={() => setDay(istDate(0))}>Today</button>
          <button type="button" className={preset(1)} onClick={() => setDay(istDate(1))}>Tomorrow</button>
          <input type="date" aria-label="Pick a date" className={`${inputCls} !w-auto !py-2`} value={day}
            onChange={(e) => e.target.value && setDay(e.target.value)} />
        </div>
      </div>

      {waiting > 0 && (
        <Link href="/milkman/customers"
          className="mt-4 flex items-center justify-between gap-3 rounded-card bg-ink px-5 py-3 text-sm font-bold text-white">
          <span>{waiting} {waiting === 1 ? "payment is" : "payments are"} waiting for you to check</span>
          <span aria-hidden="true">Check now →</span>
        </Link>
      )}

      {data.loading && !d && <Loading />}
      {data.error && <div className="mt-4"><ErrorNote message={data.error} onRetry={data.reload} /></div>}
      {actionError && <div className="mt-4"><ErrorNote message={actionError} /></div>}

      {d && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Houses to visit" value={d.stops.length} />
            <Stat label="Orders" value={d.total_orders} />
            <Stat label="Packets to load" value={d.total_packets} />
            <Stat label="Order value" value={rupees(d.items_total)} />
          </div>

          {d.packets.length > 0 && (
            <Card className="mt-4">
              <h2 className="text-sm font-extrabold">Load the van</h2>
              <ul className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {d.packets.map((p) => (
                  <li key={p.product_id} className="flex items-center gap-3 rounded-[16px] bg-mist p-2.5 pr-4">
                    <Thumb packet={p} size="h-16 w-16" />
                    <span className="min-w-0 flex-1 leading-snug">
                      <span className="block font-bold">{p.name}</span>
                      <span className="block text-xs text-slate">{p.brand} · {p.size}</span>
                    </span>
                    <span className="font-display text-2xl font-semibold tabular-nums">× {p.quantity}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {d.stops.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate">No orders for this day.</p>
          ) : (
            <ul className="mt-4 grid gap-3 lg:grid-cols-2">
              {d.stops.map((s) => {
                const allDelivered = s.orders.every((o) => o.status === "delivered");
                return (
                  <li key={s.customer_id} className="rounded-card border border-line p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/milkman/customers/${s.customer_id}`} className="text-base font-extrabold underline-offset-4 hover:underline">{s.name}</Link>
                        <a href={`tel:+91${s.phone}`} className="mt-0.5 inline-flex items-center gap-1 text-sm text-slate">
                          <Phone className="h-3.5 w-3.5" /> {s.phone}
                        </a>
                        {(s.address || s.route) && (
                          <p className="mt-0.5 flex items-start gap-1 text-sm text-slate">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{[s.route, s.address].filter(Boolean).join(" · ")}</span>
                          </p>
                        )}
                      </div>
                      <button type="button" className={btnGhost} disabled={allDelivered}
                        onClick={() => mark(`/milkman/customers/${s.customer_id}/status`, { day, status: "delivered" })}>
                        {allDelivered ? "Delivered" : "Deliver all"}
                      </button>
                    </div>

                    <ul className="mt-3 space-y-3">
                      {s.orders.map((o, i) => (
                        <li key={o.id} className="rounded-xl bg-mist p-3">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-bold text-slate">
                              {s.orders.length > 1 ? `Order ${i + 1} of ${s.orders.length}` : "Order"} · #{o.id}
                              {o.daily && <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] text-ink">Daily supply</span>}
                            </p>
                            <StatusChip status={o.status} />
                          </div>
                          <ul className="mt-2 space-y-2 text-sm">
                            {o.lines.map((l, j) => (
                              <li key={j} className="flex items-center gap-3">
                                <Thumb packet={l} size="h-12 w-12" />
                                <span className="min-w-0 flex-1 leading-snug">
                                  <span className="block font-semibold">{l.name}</span>
                                  <span className="block text-xs text-slate">{l.size}</span>
                                </span>
                                <span className="font-bold tabular-nums">× {l.quantity}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-2 flex items-center justify-between">
                            <span className="text-sm font-extrabold">{rupees(o.items_total)}</span>
                            <span className="flex gap-2">
                              {(["delivered", "missed", "placed"] as const).filter((st) => st !== o.status).map((st) => (
                                <button key={st} type="button"
                                  onClick={() => mark(`/milkman/orders/${o.id}/status`, { status: st }, "PATCH")}
                                  className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold capitalize">
                                  {st === "placed" ? "Undo" : st}
                                </button>
                              ))}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
