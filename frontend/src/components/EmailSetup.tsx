"use client";

import { Check, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { CodeSent, User } from "@/lib/types";
import { CodeField, useCountdown } from "./CodeField";
import { Card, ErrorNote, btnGhost, btnPrimary, inputCls } from "./ui";

/**
 * The email on the account, which is where a forgotten-password code goes. Adding or changing it needs a code sent
 * to that address, so nobody can attach an email that is not theirs.
 */
export function EmailSetup() {
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<CodeSent | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wait = useCountdown();

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<CodeSent>("/auth/email/start", { body: { email } });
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
      const u = await api<User>("/auth/email/verify", { body: { email, code } });
      setUser(u);
      setEditing(false);
      setSent(null);
      setEmail("");
      setCode("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    setEditing(false);
    setSent(null);
    setError(null);
    setCode("");
  };

  return (
    <Card>
      <p className="flex items-center gap-2 text-xs font-semibold text-slate"><Mail className="h-3.5 w-3.5" /> Email</p>

      {!editing && (
        <>
          {user?.email ? (
            <p className="mt-1 flex items-center gap-2 font-bold">
              {user.email} <Check className="h-4 w-4" aria-label="Verified" />
            </p>
          ) : (
            <p className="mt-1 text-sm">
              <b>No email yet.</b> Add one so you can reset your password if you forget it.
            </p>
          )}
          <button type="button" onClick={() => setEditing(true)} className={`${btnGhost} mt-3`}>
            {user?.email ? "Change email" : "Add email"}
          </button>
        </>
      )}

      {editing && !sent && (
        <form onSubmit={send} className="mt-2 space-y-3">
          <input className={inputCls} type="email" inputMode="email" autoComplete="email" value={email} required
            placeholder="you@example.com" aria-label="Email address" onChange={(e) => setEmail(e.target.value)} />
          {error && <ErrorNote message={error} />}
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !email.includes("@")} className={btnPrimary}>
              {busy ? "Sending…" : "Send code"}
            </button>
            <button type="button" onClick={cancel} className={btnGhost}>Cancel</button>
          </div>
        </form>
      )}

      {editing && sent && (
        <form onSubmit={verify} className="mt-2 space-y-3">
          <p className="text-sm">We sent a 6-digit code to <b>{sent.email}</b>.</p>
          <CodeField value={code} onChange={setCode} autoFocus />
          {error && <ErrorNote message={error} />}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy || code.length !== 6} className={btnPrimary}>
              {busy ? "Checking…" : "Verify"}
            </button>
            <button type="button" onClick={() => send()} disabled={busy || wait.left > 0} className={btnGhost}>
              {wait.left > 0 ? `Send again in ${wait.left}s` : "Send again"}
            </button>
            <button type="button" onClick={cancel} className="text-sm font-bold underline underline-offset-4">Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}
