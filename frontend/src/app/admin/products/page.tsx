"use client";

import { Upload } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { PacketArt } from "@/components/PacketArt";
import { Card, ErrorNote, Field, Loading, btnPrimary, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDateTime, rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Row = {
  id: number; category_id: number; category: string; brand: string; name: string; size: string;
  image_url: string | null; is_active: boolean; sold_by: number;
};
type Category = { id: number; name: string };
type PriceRow = { milkman: string; price: number; changed_at: string };

function ProductRow({ p, onChanged }: { p: Row; onChanged: (p: Row) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<PriceRow[] | null>(null);

  const run = async (fn: () => Promise<Row>) => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await fn());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const upload = (f: File) => run(() => {
    const form = new FormData();
    form.append("file", f);
    return api<Row>(`/admin/products/${p.id}/image`, { form });
  });

  const toggleHistory = async () => {
    if (history) return setHistory(null);
    try {
      setHistory(await api<PriceRow[]>(`/admin/products/${p.id}/price-history`));
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <li className={`rounded-card border border-line p-3 ${p.is_active ? "" : "bg-mist"}`}>
      <div className="flex items-center gap-3">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-mist">
          <PacketArt product={p} className="h-12 w-12" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{p.brand} {p.name}</p>
          <p className="text-xs text-slate">{p.size} · sold by {p.sold_by} {p.sold_by === 1 ? "milkman" : "milkmen"}</p>
          {error && <p className="mt-1 text-xs font-bold">{error}</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => file.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink px-3 py-1.5 text-xs font-bold">
          <Upload className="h-3.5 w-3.5" /> {p.image_url ? "Change picture" : "Add picture"}
        </button>
        <button type="button" disabled={busy}
          onClick={() => run(() => api<Row>(`/admin/products/${p.id}`, { method: "PATCH", body: { is_active: !p.is_active } }))}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold">
          {p.is_active ? "Retire" : "Bring back"}
        </button>
        <button type="button" onClick={toggleHistory} className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold">
          {history ? "Hide prices" : "Price history"}
        </button>
      </div>
      {history && (
        history.length === 0 ? <p className="mt-3 text-xs text-slate">No milkman has priced this packet yet.</p> : (
          <ul className="mt-3 divide-y divide-line rounded-xl bg-mist px-3 text-xs">
            {history.map((h, i) => (
              <li key={i} className="flex justify-between gap-3 py-2">
                <span>{h.milkman}</span>
                <span><b>{rupees(h.price)}</b> <span className="text-slate">{fmtDateTime(h.changed_at)}</span></span>
              </li>
            ))}
          </ul>
        )
      )}
    </li>
  );
}

function AddProduct({ categories, onAdded }: { categories: Category[]; onAdded: (p: Row) => void }) {
  const [form, setForm] = useState({ category_id: "", brand: "", name: "", size_label: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = form.category_id && form.brand.trim() && form.name.trim() && form.size_label.trim();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onAdded(await api<Row>("/admin/products", { body: { ...form, category_id: Number(form.category_id) } }));
      setForm({ ...form, brand: "", name: "", size_label: "" });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-sm font-extrabold">Add a packet to the catalogue</h2>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Category">
          <select className={inputCls} value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
            <option value="">Select…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Brand"><input className={inputCls} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></Field>
        <Field label="Packet name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Size" hint="For example 500 ml or 1 kg."><input className={inputCls} value={form.size_label} onChange={(e) => setForm({ ...form, size_label: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          {error && <div className="mb-3"><ErrorNote message={error} /></div>}
          <button type="submit" disabled={!valid || busy} className={btnPrimary}>{busy ? "Adding…" : "Add packet"}</button>
        </div>
      </form>
      <p className="mt-3 text-xs text-slate">After adding, use “Add picture” on the new packet. Milkmen then choose it for their shop.</p>
    </Card>
  );
}

export default function ProductsPage() {
  const products = useApi<Row[]>("/admin/products");
  const categories = useApi<Category[]>("/admin/categories");

  const replace = (p: Row) => products.setData((rows) => rows && rows.map((r) => (r.id === p.id ? p : r)));
  const append = (p: Row) => products.setData((rows) => rows && [...rows, p]);

  const groups = new Map<string, Row[]>();
  for (const p of products.data ?? []) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Packet catalogue</h1>
      <p className="text-sm text-slate">You manage the packets and pictures. Each milkman picks from this list and sets his own price.</p>
      {products.loading && !products.data && <Loading />}
      {products.error && <div className="mt-4"><ErrorNote message={products.error} onRetry={products.reload} /></div>}

      {[...groups.entries()].map(([category, rows]) => (
        <section key={category} className="mt-6">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate">{category}</h2>
          <ul className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {rows.map((p) => <ProductRow key={p.id} p={p} onChanged={replace} />)}
          </ul>
        </section>
      ))}

      {categories.data && <div className="mt-8 md:max-w-2xl"><AddProduct categories={categories.data} onAdded={append} /></div>}
    </>
  );
}
