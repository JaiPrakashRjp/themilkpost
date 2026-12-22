"use client";

import { useEffect, useState } from "react";
import { inputCls } from "./ui";

/** The six digits from the email. A phone offers to fill the code from the message when it arrives. */
export function CodeField({ value, onChange, autoFocus = false }: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <input className={`${inputCls} text-center font-display text-3xl font-semibold tracking-[0.5em] tabular-nums`}
      inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={value} autoFocus={autoFocus}
      aria-label="6-digit code" placeholder="••••••"
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
  );
}

/** Counts down from `seconds` after `restart()`; `left` is 0 when asking for another code is allowed. */
export function useCountdown(): { left: number; restart: (seconds: number) => void } {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, restart: setLeft };
}
