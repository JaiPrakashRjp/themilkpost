"use client";

import { ChevronRight, Phone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PaymentsToCheck } from "@/components/PaymentsToCheck";
import { ErrorNote, Loading, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate, rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Customer = {
  id: number; name: string; phone: string; address: string | null; route: string | null;
  is_active: boolean; orders: number; last_order_date: string | null; balance: number;
  daily: string | null; daily_status: "active" | "paused" | null; daily_pause_reason: string | null;
};

function Row({ c, onSaved }: { c: Customer; onSaved: (c: Customer) => void }) {
  const [route, setRoute] = useState(c.route ?? "");
  const [address, setAddress] = useState(c.address ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = route !== (c.route ?? "") || address !== (c.address ?? "");
  const [tokens, setTokens] = useState("");
  const [tokenBusy, setTokenBusy] = useState(false);
  const amount = Number(tokens);
  const tokensOk = tokens.trim() !== "" && Number.isFinite(amount) && amount !== 0 && Math.abs(amount) <= 50000;

  const addTokens = async () => {
    setTokenBusy(true);
    setError(null);
    try {
      onSaved(await api<Customer>(`/milkman/customers/${c.id}/tokens`, { body: { amount } }));
      setTokens("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setTokenBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<Customer>(`/milkman/customers/${c.id}`, { method: "PATCH", body: { route, address } }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-card border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link href={`/milkman/customers/${c.id}`} className="inline-flex items-center gap-0.5 font-extrabold underline-offset-4 hover:underline">
            {c.name} <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <a href={`tel:+91${c.phone}`} className="inline-flex items-center gap-1 text-sm text-slate">
            <Phone className="h-3.5 w-3.5" /> {c.phone}
          </a>
        </div>
        <p className="text-right text-xs text-slate">
          <span className="font-bold text-ink">{rupees(c.balance)} tokens</span>
          <br />{c.orders} {c.orders === 1 ? "order" : "orders"} · {c.last_order_date ? `last ${fmtDate(c.last_order_date)}` : "no orders yet"}
        </p>
      </div>
      {c.daily && (
        <p className="mt-2 rounded-lg bg-mist px-3 py-2 text-xs">
          <span className="font-bold">Daily supply{c.daily_status === "paused" ? " (paused)" : ""}:</span> {c.daily}
          {c.daily_status === "paused" && c.daily_pause_reason && <> · {c.daily_pause_reason}</>}
        </p>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
        <input aria-label="Route or street" className={`${inputCls} !py-2`} placeholder="Route / street"
          maxLength={80} value={route} onChange={(e) => setRoute(e.target.value)} />
        <input aria-label="Address" className={`${inputCls} !py-2`} placeholder="Address" maxLength={300}
          value={address} onChange={(e) => setAddress(e.target.value)} />
        <button type="button" disabled={!dirty || busy} onClick={save}
          className="btn btn-primary px-4 py-2 text-xs">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">₹</span>
        <input aria-label={`Money received from ${c.name}`} className={`${inputCls} !w-32 !py-2`} inputMode="decimal"
          placeholder="Received" value={tokens} onChange={(e) => setTokens(e.target.value.replace(/[^0-9.\-]/g, ""))} />
        <button type="button" disabled={!tokensOk || tokenBusy} onClick={addTokens}
          className="rounded-lg border-2 border-ink px-4 py-2 text-xs font-bold disabled:opacity-40">
          {tokenBusy ? "Adding…" : amount < 0 ? "Take back tokens" : "Add tokens"}
        </button>
        <span className="text-xs text-slate">Type what they paid you. A minus corrects a mistake.</span>
      </div>
      {error && <p className="mt-1 text-xs font-bold">{error}</p>}
    </li>
  );
}

export default function CustomersPage() {
  const customers = useApi<Customer[]>("/milkman/customers", { live: true });
  const replace = (saved: Customer) =>
    customers.setData((rows) => rows && rows.map((r) => (r.id === saved.id ? saved : r)));

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Customers</h1>
      <p className="text-sm text-slate">Add tokens when a customer pays you. Add a route or street so your delivery list follows your walk.</p>
      <PaymentsToCheck onApproved={customers.reload} />
      {customers.loading && !customers.data && <Loading />}
      {customers.error && <div className="mt-4"><ErrorNote message={customers.error} onRetry={customers.reload} /></div>}
      {customers.data?.length === 0 && (
        <p className="py-16 text-center text-sm text-slate">No customers yet. They appear when someone picks you at sign-up.</p>
      )}
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {customers.data?.map((c) => <Row key={c.id} c={c} onSaved={replace} />)}
      </ul>
    </>
  );
}
