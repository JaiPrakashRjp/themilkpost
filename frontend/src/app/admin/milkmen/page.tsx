"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { Card, ErrorNote, Field, Loading, btnPrimary, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export type MilkmanRow = {
  id: number; shop_name: string; name: string; phone: string; is_active: boolean; cutoff_label: string;
  customers: number; orders: number; delivered_orders: number; items_total: number; tokens_received: number;
};

function AddMilkman({ onAdded }: { onAdded: () => void }) {
  const [form, setForm] = useState({ name: "", phone: "", password: "", shop_name: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const valid = form.name.trim().length >= 2 && form.phone.length === 10 && form.password.length >= 8 &&
    form.shop_name.trim().length >= 2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/admin/milkmen", { body: form });
      setForm({ name: "", phone: "", password: "", shop_name: "" });
      onAdded();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-sm font-extrabold">Add a milkman</h2>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Shop name"><input className={inputCls} value={form.shop_name} onChange={set("shop_name")} /></Field>
        <Field label="Owner's name"><input className={inputCls} value={form.name} onChange={set("name")} /></Field>
        <Field label="Mobile number (login ID)">
          <input className={inputCls} inputMode="numeric" maxLength={10} value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })} />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <PasswordInput autoComplete="new-password" value={form.password} onChange={set("password")} />
        </Field>
        <div className="sm:col-span-2">
          {error && <div className="mb-3"><ErrorNote message={error} /></div>}
          <button type="submit" disabled={!valid || busy} className={btnPrimary}>{busy ? "Adding…" : "Add milkman"}</button>
        </div>
      </form>
    </Card>
  );
}

export default function MilkmenPage() {
  const list = useApi<MilkmanRow[]>("/admin/milkmen");

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Milkmen</h1>
      {list.loading && !list.data && <Loading />}
      {list.error && <div className="mt-4"><ErrorNote message={list.error} onRetry={list.reload} /></div>}

      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {list.data?.map((m) => (
          <li key={m.id}>
            <Link href={`/admin/milkmen/${m.id}`}
              className="flex items-center justify-between gap-3 rounded-card border border-line p-4 hover:bg-mist">
              <div className="min-w-0">
                <p className="truncate font-extrabold">
                  {m.shop_name}
                  {!m.is_active && <span className="ml-2 rounded-full bg-mist px-2 py-0.5 text-xs text-slate">inactive</span>}
                </p>
                <p className="text-sm text-slate">{m.name} · +91 {m.phone}</p>
                <p className="mt-1 text-xs text-slate">
                  {m.customers} customers · {m.orders} orders · {rupees(m.items_total)} sold · {rupees(m.tokens_received)} received as tokens
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6 md:max-w-2xl"><AddMilkman onAdded={list.reload} /></div>
    </>
  );
}
