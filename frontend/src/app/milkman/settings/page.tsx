"use client";

import { useEffect, useState } from "react";
import { EmailSetup } from "@/components/EmailSetup";
import { Card, ErrorNote, Field, Loading, btnPrimary, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useApi } from "@/lib/useApi";

type Profile = {
  name: string; phone: string; shop_name: string; address: string | null; cutoff: string; cutoff_label: string;
  upi_id: string | null;
};

export default function SettingsPage() {
  const profile = useApi<Profile>("/milkman/profile");
  const [shop, setShop] = useState("");
  const [address, setAddress] = useState("");
  const [cutoff, setCutoff] = useState("21:00");
  const [upi, setUpi] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = profile.data;
    if (!p) return;
    setShop(p.shop_name);
    setAddress(p.address ?? "");
    setCutoff(p.cutoff);
    setUpi(p.upi_id ?? "");
  }, [profile.data]);

  const save = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await api<Profile>("/milkman/profile", {
        method: "PATCH", body: { shop_name: shop, address, cutoff, upi_id: upi },
      });
      profile.setData(saved);
      setMessage(`Saved. Customers can order until ${saved.cutoff_label}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Settings</h1>
      {profile.loading && !profile.data && <Loading />}
      {profile.error && <div className="mt-4"><ErrorNote message={profile.error} onRetry={profile.reload} /></div>}

      {profile.data && (
        <div className="mt-4 grid gap-4 md:max-w-xl">
          <Card>
            <p className="text-lg font-extrabold">{profile.data.name}</p>
            <p className="text-sm text-slate">+91 {profile.data.phone}</p>
          </Card>

          <EmailSetup />

          <Card className="space-y-4">
            <Field label="Shop name">
              <input className={inputCls} value={shop} maxLength={120} onChange={(e) => setShop(e.target.value)} />
            </Field>
            <Field label="Shop address">
              <input className={inputCls} value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} />
            </Field>
            <Field label="Your UPI ID"
              hint="Customers see this in their wallet and pay you on it. When they pay, add their tokens on the Customers page.">
              <input className={inputCls} value={upi} maxLength={100} placeholder="name@bank" autoCapitalize="none"
                onChange={(e) => setUpi(e.target.value)} />
            </Field>
            <Field label="Order cutoff time"
              hint="Customers can order for tomorrow morning only until this time each day (Indian time). 12:00 AM means midnight, so ordering stays open all day.">
              <input type="time" className={inputCls} value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
            </Field>
            {error && <ErrorNote message={error} />}
            {message && <p role="status" className="text-sm font-semibold">{message}</p>}
            <button type="button" onClick={save} disabled={busy || shop.trim().length < 2 || !cutoff}
              className={btnPrimary}>
              {busy ? "Saving…" : "Save settings"}
            </button>
          </Card>
        </div>
      )}
    </>
  );
}
