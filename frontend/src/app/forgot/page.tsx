"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { CodeField, useCountdown } from "@/components/CodeField";
import { ErrorNote, Field, btnPrimary, inputCls } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { api, errorText } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";

type Step = "ask" | "reset" | "done";

export default function ForgotPasswordPage() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [who, setWho] = useState(""); // a mobile number or an email
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<Step>("ask");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wait = useCountdown();

  useEffect(() => {
    if (ready && user) router.replace(homeFor(user.role));
  }, [ready, user, router]);

  const identifier = who.trim();
  const looksValid = /^[6-9]\d{9}$/.test(identifier) || /.+@.+\..+/.test(identifier);

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/forgot", { body: { identifier } });
      setStep("reset");
      setCode("");
      wait.restart(60);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/reset", { body: { identifier, code, new_password: password } });
      setStep("done");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (step === "done") {
    return (
      <AuthShell
        headline={<>All <em className="font-medium">set.</em></>}
        blurb="Your password is changed. Anyone signed in with the old one has been signed out."
        eyebrow="Done"
        title="Password changed"
        subtitle="You can sign in with your new password now."
      >
        <Link href="/login" className={`${btnPrimary} rv rv-hide block w-full text-center`}>Go to sign in</Link>
      </AuthShell>
    );
  }

  if (step === "reset") {
    return (
      <AuthShell
        headline={<>Check your <em className="font-medium">email.</em></>}
        blurb="If your account has an email on file, the code is on its way."
        eyebrow="Forgot password"
        title="Set a new password"
        subtitle="Enter the 6-digit code from the email, then choose a new password."
        footer={<>No email arrived? Your account may have no email yet. Ask your milkman or the admin for help.</>}
      >
        <form onSubmit={reset} className="space-y-4">
          <Field label="6-digit code" className="rv rv-hide">
            <CodeField value={code} onChange={setCode} autoFocus />
          </Field>
          <Field label="New password" hint="At least 8 characters." className="rv rv-hide">
            <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {error && <ErrorNote message={error} />}
          <button type="submit" disabled={busy || code.length !== 6 || password.length < 8} className={`${btnPrimary} rv rv-hide w-full`}>
            {busy ? "Saving…" : "Change password"}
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
      headline={<>Forgot your <em className="font-medium">password?</em></>}
      blurb="It happens. We will email you a code to set a new one."
      eyebrow="Forgot password"
      title="Find your account"
      subtitle="Enter your mobile number or your email."
      footer={<>Remembered it? <Link href="/login" className="font-bold text-ink underline underline-offset-4">Sign in</Link></>}
    >
      <form onSubmit={sendCode} className="space-y-4">
        <Field label="Mobile number or email" className="rv rv-hide">
          <input className={inputCls} inputMode="email" autoComplete="username" autoCapitalize="none" value={who}
            onChange={(e) => setWho(e.target.value)} placeholder="10-digit number or you@example.com" required />
        </Field>
        {error && <ErrorNote message={error} />}
        <button type="submit" disabled={busy || !looksValid} className={`${btnPrimary} rv rv-hide w-full`}>
          {busy ? "Sending…" : "Send me a code"}
        </button>
      </form>
    </AuthShell>
  );
}
