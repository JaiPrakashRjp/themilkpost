"use client";

import { Phone } from "lucide-react";
import { useState } from "react";
import { ErrorNote, Loading, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Customer = {
  id: number; name: string; phone: string; address: string | null; route: string | null;
  is_active: boolean; orders: number; last_order_date: string | null;
};

function Row({ c, onSaved }: { c: Customer; onSaved: (c: Customer) => void }) {
  const [route, setRoute] = useState(c.route ?? "");
  const [address, setAddress] = useState(c.address ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = route !== (c.route ?? "") || address !== (c.address ?? "");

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
          <p className="font-extrabold">{c.name}</p>
          <a href={`tel:+91${c.phone}`} className="inline-flex items-center gap-1 text-sm text-slate">
            <Phone className="h-3.5 w-3.5" /> {c.phone}
          </a>
        </div>
        <p className="text-right text-xs text-slate">
          {c.orders} {c.orders === 1 ? "order" : "orders"}
          <br />{c.last_order_date ? `last ${fmtDate(c.last_order_date)}` : "no orders yet"}
        </p>
      </div>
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
      {error && <p className="mt-1 text-xs font-bold">{error}</p>}
    </li>
  );
}

export default function CustomersPage() {
  const customers = useApi<Customer[]>("/milkman/customers");
  const replace = (saved: Customer) =>
    customers.setData((rows) => rows && rows.map((r) => (r.id === saved.id ? saved : r)));

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Customers</h1>
      <p className="text-sm text-slate">Add a route or street so your delivery list follows your walk.</p>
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
