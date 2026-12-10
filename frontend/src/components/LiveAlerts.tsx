"use client";

import { Bell, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { rupees } from "@/lib/format";
import { LIVE_EVENT } from "@/lib/useApi";

type Alert = { id: number; text: string };

type MilkmanActivity = {
  orders: { id: number; customer: string; status: string; total: number; daily: boolean }[];
  payments: { id: number; customer: string; amount: number }[];
};
type CustomerActivity = {
  orders: { id: number; status: string; total: number }[];
  payments: { id: number; status: string; amount: number }[];
};

const EVERY_MS = 10_000;
const ASKED_KEY = "milkman.alerts.asked";

/** A short, soft beep. Browsers only allow sound after the person has tapped something on the page, so it may stay silent. */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
    osc.onended = () => ctx.close();
  } catch {
    /* no sound available */
  }
}

/**
 * Watches the server for news and tells the person: a banner, a beep, a flashing tab title, and a real notification
 * when they allowed it (browsers only offer that on https). Pages that use useApi(..., { live: true }) reload quietly.
 */
export function LiveAlerts({ role }: { role: "milkman" | "customer" }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [canAsk, setCanAsk] = useState(false);
  const seen = useRef<Map<string, string> | null>(null); // "order:12" -> its status; null until the first answer
  const unseen = useRef(0);
  const baseTitle = useRef("");
  const nextId = useRef(1);

  const say = (text: string) => {
    const id = nextId.current++;
    setAlerts((a) => [...a.slice(-2), { id, text }]);
    setTimeout(() => setAlerts((a) => a.filter((x) => x.id !== id)), 9000);
    beep();
    if (document.hidden) {
      unseen.current += 1;
      if ("Notification" in window && window.isSecureContext && Notification.permission === "granted") {
        try {
          new Notification("MILKpost", { body: text, tag: "milkpost" });
        } catch {
          /* some phones only allow notifications through a service worker */
        }
      }
    }
  };

  useEffect(() => {
    baseTitle.current = document.title;
    let stopped = false;

    // Returns true when anything changed since the last answer. The very first answer only sets the starting point.
    const compare = (now: Map<string, string>, news: (key: string, was: string | undefined, is: string) => void) => {
      const before = seen.current;
      seen.current = now;
      if (!before) return false;
      let changed = false;
      for (const [key, is] of now) {
        const was = before.get(key);
        if (was !== is) {
          changed = true;
          news(key, was, is);
        }
      }
      return changed;
    };

    const check = async () => {
      try {
        let changed = false;
        if (role === "milkman") {
          const a = await api<MilkmanActivity>("/milkman/activity");
          const orders = new Map(a.orders.map((o) => [`order:${o.id}`, o]));
          const payments = new Map(a.payments.map((p) => [`payment:${p.id}`, p]));
          const now = new Map<string, string>([
            ...a.orders.map((o): [string, string] => [`order:${o.id}`, o.status]),
            ...a.payments.map((p): [string, string] => [`payment:${p.id}`, "pending"]),
          ]);
          changed = compare(now, (key, was, is) => {
            const o = orders.get(key);
            const p = payments.get(key);
            if (o && was === undefined && is === "placed") {
              say(`${o.daily ? "Daily supply order" : "New order"} from ${o.customer}: ${rupees(o.total)}`);
            } else if (o && is === "cancelled") {
              say(`${o.customer} cancelled an order of ${rupees(o.total)}`);
            } else if (p && was === undefined) {
              say(`${p.customer} sent a payment of ${rupees(p.amount)} to check`);
            }
          });
        } else {
          const a = await api<CustomerActivity>("/customer/activity");
          const orders = new Map(a.orders.map((o) => [`order:${o.id}`, o]));
          const payments = new Map(a.payments.map((p) => [`payment:${p.id}`, p]));
          const now = new Map<string, string>([
            ...a.orders.map((o): [string, string] => [`order:${o.id}`, o.status]),
            ...a.payments.map((p): [string, string] => [`payment:${p.id}`, p.status]),
          ]);
          changed = compare(now, (key, was, is) => {
            const o = orders.get(key);
            const p = payments.get(key);
            if (o && was === "placed" && is === "delivered") say(`Your order #${o.id} was delivered`);
            else if (o && was === "placed" && is === "missed") say(`Order #${o.id} could not be delivered. Your tokens were returned.`);
            else if (p && was === "pending" && is === "approved") say(`${rupees(p.amount)} was added to your tokens`);
            else if (p && was === "pending" && is === "rejected") say(`Your payment of ${rupees(p.amount)} was not approved`);
          });
        }
        if (changed && !stopped) window.dispatchEvent(new Event(LIVE_EVENT));
      } catch {
        /* offline for a moment: try again next time */
      }
    };

    check();
    const timer = setInterval(check, EVERY_MS);

    // While the tab is hidden and there is news, the title alternates so it catches the eye in the tab strip.
    const flash = setInterval(() => {
      if (document.hidden && unseen.current > 0) {
        document.title = document.title.startsWith("(") ? baseTitle.current : `(${unseen.current}) New on MILKpost`;
      }
    }, 1000);
    const back = () => {
      if (!document.hidden) {
        unseen.current = 0;
        document.title = baseTitle.current;
      }
    };
    document.addEventListener("visibilitychange", back);

    let asked: string | null = "1";
    try {
      asked = localStorage.getItem(ASKED_KEY);
    } catch {
      /* storage blocked: do not nag */
    }
    setCanAsk("Notification" in window && window.isSecureContext && Notification.permission === "default" && asked === null);

    return () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(flash);
      document.removeEventListener("visibilitychange", back);
      document.title = baseTitle.current;
    };
    // say() only uses refs and setState, so this effect runs once per role
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const rememberAsked = () => {
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      /* ignore */
    }
    setCanAsk(false);
  };

  const ask = async () => {
    rememberAsked();
    try {
      await Notification.requestPermission();
    } catch {
      /* ignore */
    }
  };

  if (alerts.length === 0 && !canAsk) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[76px] z-[70] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {alerts.map((a) => (
        <p key={a.id} role="status"
          className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-[18px] bg-ink px-4 py-3 text-sm font-semibold text-white shadow-card">
          <Bell className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{a.text}</span>
          <button type="button" onClick={() => setAlerts((x) => x.filter((y) => y.id !== a.id))} aria-label="Dismiss"
            className="-mr-1 shrink-0 rounded-full p-1 hover:bg-white/15">
            <X className="h-4 w-4" />
          </button>
        </p>
      ))}
      {canAsk && (
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[18px] border-2 border-ink bg-white px-4 py-3 text-sm">
          <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 font-semibold">Get alerts even when this tab is in the background.</span>
          <button type="button" onClick={ask} className="shrink-0 rounded-full bg-ink px-4 py-1.5 text-xs font-bold text-white">
            Turn on
          </button>
          <button type="button" onClick={rememberAsked} aria-label="Not now" className="-mr-1 shrink-0 rounded-full p-1 hover:bg-mist">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
