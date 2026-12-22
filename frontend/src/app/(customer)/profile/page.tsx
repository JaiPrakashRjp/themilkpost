"use client";

import { LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { EmailSetup } from "@/components/EmailSetup";
import { Shell } from "@/components/Shell";
import { Card, ErrorNote, Field, Loading, PageTitle, btnGhost, btnPrimary, inputCls } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useShop } from "@/lib/shop";
import { useApi } from "@/lib/useApi";

type Profile = { name: string; phone: string; address: string | null };

export default function ProfilePage() {
  const { logout } = useAuth();
  const { home, notify } = useShop();
  const profile = useApi<Profile>("/customer/profile");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile.data) setAddress(profile.data.address ?? "");
  }, [profile.data]);

  const save = async () => {
    setSaving(true);
    try {
      await api("/customer/profile", { method: "PATCH", body: { address } });
      notify("Address saved");
    } catch (e) {
      notify(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Shell>
      <PageTitle>Profile</PageTitle>
      {profile.loading && !profile.data && <Loading />}
      {profile.error && <div className="mt-4"><ErrorNote message={profile.error} onRetry={profile.reload} /></div>}

      {profile.data && (
        <div className="mt-4 grid gap-4 md:max-w-xl">
          <Card>
            <p className="text-lg font-extrabold">{profile.data.name}</p>
            <p className="text-sm text-slate">+91 {profile.data.phone}</p>
          </Card>

          <EmailSetup />

          <Card>
            <Field label="Delivery address" hint="Your milkman uses this to find your door.">
              <textarea className={inputCls} rows={3} maxLength={300} value={address}
                onChange={(e) => setAddress(e.target.value)} />
            </Field>
            <button type="button" onClick={save} disabled={saving} className={`${btnPrimary} mt-3`}>
              {saving ? "Saving…" : "Save address"}
            </button>
          </Card>

          <Card>
            <p className="text-xs font-semibold text-slate">Your milkman</p>
            <p className="font-bold">{home.milkman.shop_name}</p>
            <p className="text-sm text-slate">{home.milkman.name} · +91 {home.milkman.phone}</p>
            <p className="mt-1 text-sm text-slate">Orders close at {home.milkman.cutoff_label} for next-morning delivery.</p>
            <p className="mt-2 text-xs text-slate">To change milkman, use the picker at the top of the page.</p>
          </Card>

          <button type="button" onClick={logout} className={`${btnGhost} inline-flex items-center justify-center gap-2`}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </Shell>
  );
}
