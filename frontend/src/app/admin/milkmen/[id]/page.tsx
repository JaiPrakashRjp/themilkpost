"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ErrorNote, Loading, Stat, StatusChip, btnGhost } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate, fmtDateTime, rupees } from "@/lib/format";
import type { OrderStatus } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import type { MilkmanRow } from "../page";

type Detail = {
  milkman: MilkmanRow;
  address: string | null;
  customers: { id: number; name: string; phone: string; address: string | null; orders: number; items_total: number }[];
  orders: {
    id: number; customer: string; delivery_date: string; status: OrderStatus; items_total: number;
    platform_fee: number; summary: string;
  }[];
  price_history: { brand: string; name: string; size: string; price: number; changed_at: string }[];
};

const TABS = ["Customers", "Orders", "Price history"] as const;

export default function MilkmanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const detail = useApi<Detail>(`/admin/milkmen/${id}`);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Customers");
  const [error, setError] = useState<string | null>(null);

  const toggle = async (active: boolean) => {
    setError(null);
    try {
      await api(`/admin/milkmen/${id}`, { method: "PATCH", body: { is_active: active } });
      detail.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const d = detail.data;
  return (
    <>
      <Link href="/admin/milkmen" className="inline-flex items-center gap-1 text-sm font-semibold text-slate">
        <ArrowLeft className="h-4 w-4" /> All milkmen
      </Link>
      {detail.loading && !d && <Loading />}
      {detail.error && <div className="mt-4"><ErrorNote message={detail.error} onRetry={detail.reload} /></div>}
      {error && <div className="mt-4"><ErrorNote message={error} /></div>}

      {d && (
        <>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">{d.milkman.shop_name}</h1>
              <p className="text-sm text-slate">{d.milkman.name} · +91 {d.milkman.phone}</p>
              {d.address && <p className="text-sm text-slate">{d.address}</p>}
              <p className="text-sm text-slate">Order cutoff {d.milkman.cutoff_label}</p>
            </div>
            <button type="button" className={btnGhost} onClick={() => toggle(!d.milkman.is_active)}>
              {d.milkman.is_active ? "Deactivate" : "Activate"}
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Customers" value={d.milkman.customers} />
            <Stat label="Orders" value={d.milkman.orders} />
            <Stat label="Sold" value={rupees(d.milkman.items_total)} />
            <Stat label="Platform fee earned" value={rupees(d.milkman.platform_fee_earned)} />
          </div>

          <div role="tablist" className="mt-6 flex gap-1 border-b border-line">
            {TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`border-b-[3px] px-4 py-3 text-sm font-bold ${
                  tab === t ? "border-ink text-ink" : "border-transparent text-slate"}`}>
                {t}
              </button>
            ))}
          </div>

          {tab === "Customers" && (
            d.customers.length === 0 ? <p className="py-12 text-center text-sm text-slate">No customers yet.</p> : (
              <ul className="mt-4 grid gap-2 lg:grid-cols-2">
                {d.customers.map((c) => (
                  <li key={c.id} className="rounded-card border border-line p-4">
                    <p className="font-extrabold">{c.name}</p>
                    <p className="text-sm text-slate">+91 {c.phone}{c.address ? ` · ${c.address}` : ""}</p>
                    <p className="mt-1 text-xs text-slate">{c.orders} orders · {rupees(c.items_total)}</p>
                  </li>
                ))}
              </ul>
            )
          )}

          {tab === "Orders" && (
            d.orders.length === 0 ? <p className="py-12 text-center text-sm text-slate">No orders yet.</p> : (
              <ul className="mt-4 grid gap-2">
                {d.orders.map((o) => (
                  <li key={o.id} className="rounded-card border border-line p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-extrabold">
                        #{o.id} · {o.customer}
                        <span className="ml-2 font-normal text-slate">for {fmtDate(o.delivery_date)}</span>
                      </p>
                      <StatusChip status={o.status} />
                    </div>
                    <p className="mt-1 text-sm text-slate">{o.summary}</p>
                    <p className="mt-1 text-sm font-bold">
                      {rupees(o.items_total)} <span className="font-normal text-slate">+ {rupees(o.platform_fee)} fee</span>
                    </p>
                  </li>
                ))}
              </ul>
            )
          )}

          {tab === "Price history" && (
            d.price_history.length === 0 ? <p className="py-12 text-center text-sm text-slate">No prices set yet.</p> : (
              <ul className="mt-4 divide-y divide-line rounded-card border border-line">
                {d.price_history.map((h, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span>{h.brand} {h.name} <span className="text-slate">({h.size})</span></span>
                    <span className="text-right">
                      <span className="font-extrabold">{rupees(h.price)}</span>
                      <span className="block text-xs text-slate">{fmtDateTime(h.changed_at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )
          )}
        </>
      )}
    </>
  );
}
