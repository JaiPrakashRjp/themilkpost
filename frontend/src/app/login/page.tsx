"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { ErrorNote, Field, btnPrimary, inputCls } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { errorText } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";

// Development shortcuts. Remove together with the demo accounts before going live.
const DEMO = [
  { label: "Customer", phone: "9000000003" },
  { label: "Milkman", phone: "9000000002" },
  { label: "Admin", phone: "9000000001" },
];

export default function LoginPage() {
  const { user, ready, login } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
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
      router.replace(homeFor((await login(phone.trim(), password)).role));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <AuthShell
      headline={<>Fresh by <em className="font-medium">morning.</em></>}
      blurb="Order tonight from your own milkman. It is at your door before you wake."
      eyebrow="Welcome back"
      title="Sign in"
      subtitle="Use your mobile number and password."
      footer={<>New customer? <Link href="/register" className="font-bold text-ink underline underline-offset-4">Create an account</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Mobile number" className="rv rv-hide">
          <input className={inputCls} inputMode="numeric" autoComplete="username" maxLength={10} value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="10-digit number" required />
        </Field>
        <Field label="Password" className="rv rv-hide">
          <PasswordInput autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder="Your password" required />
          <Link href="/forgot" className="mt-2 inline-block text-sm font-bold underline underline-offset-4">Forgot password?</Link>
        </Field>
        {error && <ErrorNote message={error} />}
        <button type="submit" disabled={busy || phone.length !== 10 || !password}
          className={`${btnPrimary} rv rv-hide w-full`}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>

      {process.env.NODE_ENV !== "production" && (
        <div className="rv rv-hide mt-8 rounded-card bg-mist p-4 text-xs">
          <p className="font-bold">Demo accounts (password demo1234)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button key={d.phone} type="button" onClick={() => { setPhone(d.phone); setPassword("demo1234"); }}
                className="rounded-full border border-line bg-white px-3.5 py-1.5 font-semibold transition-colors hover:border-ink">
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
