"use client";

import { useEffect, useMemo, useState } from "react";
import { PacketArt } from "@/components/PacketArt";
import { ErrorNote, Loading, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Item = {
  product_id: number; brand: string; name: string; size: string; category: string; image_url: string | null;
  listed: boolean; price: number | null; is_available: boolean;
};

function Row({ item, onSaved }: { item: Item; onSaved: (i: Item) => void }) {
  const [price, setPrice] = useState(item.price?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setPrice(item.price?.toString() ?? ""), [item.price]);

  const save = async (next: { price: string; is_available: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<Item>(`/milkman/catalog/${item.product_id}`, { method: "PUT", body: next }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const valid = price !== "" && !Number.isNaN(Number(price)) && Number(price) >= 0;
  const dirty = Number(price) !== (item.price ?? -1);

  return (
    <li className={`flex flex-wrap items-center gap-3 rounded-card border border-line p-3 ${
      item.is_available ? "" : "bg-mist"}`}>
      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-mist">
        <PacketArt product={item} className="h-11 w-11" />
      </div>
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm font-bold">{item.brand} {item.name}</p>
        <p className="text-xs text-slate">
          {item.size} · {item.listed ? (item.is_available ? `selling at ${rupees(item.price ?? 0)}` : "switched off") : "not in your shop"}
        </p>
        {error && <p className="mt-1 text-xs font-bold">{error}</p>}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold">₹</span>
        <input aria-label={`Price for ${item.name} ${item.size}`} className={`${inputCls} !w-24 !py-2`}
          inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price" />
        {!item.listed || dirty ? (
          <button type="button" disabled={busy || !valid} onClick={() => save({ price, is_available: true })}
            className="btn btn-primary px-4 py-2 text-xs">
            {item.listed ? "Save" : "Add"}
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => save({ price, is_available: !item.is_available })}
            className="rounded-lg border-2 border-ink px-3 py-2 text-xs font-bold">
            {item.is_available ? "Switch off" : "Switch on"}
          </button>
        )}
      </div>
    </li>
  );
}

export default function CatalogPage() {
  const catalog = useApi<Item[]>("/milkman/catalog");
  const [show, setShow] = useState<"all" | "mine">("all");

  const groups = useMemo(() => {
    const out = new Map<string, Item[]>();
    for (const i of catalog.data ?? []) {
      if (show === "mine" && !i.is_available) continue;
      out.set(i.category, [...(out.get(i.category) ?? []), i]);
    }
    return [...out.entries()];
  }, [catalog.data, show]);

  const replace = (saved: Item) =>
    catalog.setData((rows) => rows && rows.map((r) => (r.product_id === saved.product_id ? saved : r)));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Packets &amp; prices</h1>
          <p className="text-sm text-slate">Add packets from the catalogue to your shop and set your own price.</p>
        </div>
        <div className="flex gap-2">
          {(["all", "mine"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setShow(s)}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${show === s ? "bg-ink text-white" : "bg-mist"}`}>
              {s === "all" ? "All packets" : "In my shop"}
            </button>
          ))}
        </div>
      </div>

      {catalog.loading && !catalog.data && <Loading />}
      {catalog.error && <div className="mt-4"><ErrorNote message={catalog.error} onRetry={catalog.reload} /></div>}

      {groups.map(([category, items]) => (
        <section key={category} className="mt-6">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate">{category}</h2>
          <ul className="grid gap-2 lg:grid-cols-2">
            {items.map((i) => <Row key={i.product_id} item={i} onSaved={replace} />)}
          </ul>
        </section>
      ))}
    </>
  );
}
