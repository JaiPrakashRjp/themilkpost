"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { ErrorNote, Field, btnPrimary, inputCls } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { errorText } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import type { MilkmanChoice } from "@/lib/types";

export default function RegisterPage() {
  const { user, ready, register } = useAuth();
  const router = useRouter();
  const milkmen = useApi<MilkmanChoice[]>("/public/milkmen");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [milkmanId, setMilkmanId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && user) router.replace(homeFor(user.role));
  }, [ready, user, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await register({ name: name.trim(), phone, password, milkman_id: Number(milkmanId) });
      router.replace(homeFor(u.role));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const valid = name.trim().length >= 2 && phone.length === 10 && password.length >= 8 && milkmanId !== "";

  return (
    <AuthShell
      headline={<>Your milkman, <em className="font-medium">one tap away.</em></>}
      blurb="Pick the milkman who already delivers to your street, and order for tomorrow in seconds."
      eyebrow="New here"
      title="Create your account"
      subtitle="It takes less than a minute."
      footer={<>Already have an account? <Link href="/login" className="font-bold text-ink underline underline-offset-4">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Your name" className="rv rv-hide">
          <input className={inputCls} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Mobile number" className="rv rv-hide">
          <input className={inputCls} inputMode="numeric" autoComplete="username" maxLength={10} value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="10-digit number" required />
        </Field>
        <Field label="Your milkman" hint="Choose the milkman who delivers to your home." className="rv rv-hide">
          <select className={inputCls} value={milkmanId} onChange={(e) => setMilkmanId(e.target.value)} required>
            <option value="">{milkmen.loading ? "Loading…" : "Select a milkman"}</option>
            {milkmen.data?.map((m) => (
              <option key={m.id} value={m.id}>{m.shop_name} — {m.name} · {m.phone}</option>
            ))}
          </select>
        </Field>
        <Field label="Password" hint="At least 8 characters." className="rv rv-hide">
          <PasswordInput autoComplete="new-password" value={password}
            onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {(error || milkmen.error) && <ErrorNote message={error ?? milkmen.error ?? ""} />}
        <button type="submit" disabled={busy || !valid} className={`${btnPrimary} rv rv-hide w-full`}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthShell>
  );
}
