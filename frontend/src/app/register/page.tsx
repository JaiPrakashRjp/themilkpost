"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { CodeField, useCountdown } from "@/components/CodeField";
import { ErrorNote, Field, btnPrimary, inputCls } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { errorText } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import type { CodeSent, MilkmanChoice } from "@/lib/types";

export default function RegisterPage() {
  const { user, ready, startRegister, verifyRegister } = useAuth();
  const router = useRouter();
  const milkmen = useApi<MilkmanChoice[]>("/public/milkmen");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [milkmanId, setMilkmanId] = useState("");
  const [sent, setSent] = useState<CodeSent | null>(null); // set after the code email went out: step 2
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wait = useCountdown();

  useEffect(() => {
    if (ready && user) router.replace(homeFor(user.role));
  }, [ready, user, router]);

  const details = () => ({ name: name.trim(), phone, email: email.trim(), password, milkman_id: Number(milkmanId) });

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await startRegister(details());
      setSent(r);
      setCode("");
      wait.restart(r.resend_after_seconds);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await verifyRegister(email.trim().toLowerCase(), code);
      router.replace(homeFor(u.role));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const valid = name.trim().length >= 2 && phone.length === 10 && /.+@.+\..+/.test(email) && password.length >= 8 && milkmanId !== "";

  if (sent) {
    return (
      <AuthShell
        headline={<>Check your <em className="font-medium">email.</em></>}
        blurb="We sent a 6-digit code so we know the address is really yours."
        eyebrow="One more step"
        title="Enter your code"
        subtitle={`We sent it to ${sent.email}. It works for ${sent.expires_minutes} minutes.`}
        footer={<>Wrong details? <button type="button" onClick={() => { setSent(null); setError(null); }}
          className="font-bold text-ink underline underline-offset-4">Go back</button></>}
      >
        <form onSubmit={verify} className="space-y-4">
          <Field label="6-digit code" className="rv rv-hide">
            <CodeField value={code} onChange={setCode} autoFocus />
          </Field>
          {error && <ErrorNote message={error} />}
          <button type="submit" disabled={busy || code.length !== 6} className={`${btnPrimary} rv rv-hide w-full`}>
            {busy ? "Checking…" : "Verify and create account"}
          </button>
          <button type="button" onClick={() => sendCode()} disabled={busy || wait.left > 0}
            className="rv rv-hide w-full text-center text-sm font-bold underline underline-offset-4 disabled:no-underline disabled:opacity-60">
            {wait.left > 0 ? `Send the code again in ${wait.left}s` : "Send the code again"}
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      headline={<>Your milkman, <em className="font-medium">one tap away.</em></>}
      blurb="Pick the milkman who already delivers to your street, and order for tomorrow in seconds."
      eyebrow="New here"
      title="Create your account"
      subtitle="We will email you a code to confirm it is you."
      footer={<>Already have an account? <Link href="/login" className="font-bold text-ink underline underline-offset-4">Sign in</Link></>}
    >
      <form onSubmit={sendCode} className="space-y-4">
        <Field label="Your name" className="rv rv-hide">
          <input className={inputCls} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Mobile number" className="rv rv-hide">
          <input className={inputCls} inputMode="numeric" autoComplete="username" maxLength={10} value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="10-digit number" required />
        </Field>
        <Field label="Email" hint="We send your code here, and use it if you forget your password." className="rv rv-hide">
          <input className={inputCls} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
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
          {busy ? "Sending the code…" : "Send me a code"}
        </button>
      </form>
    </AuthShell>
  );
}
