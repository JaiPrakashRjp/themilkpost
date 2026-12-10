"use client";

import { Bell, X } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import { LIVE_EVENT } from "./useApi";

export type Note = { id: number; message: string; link: string | null; created_at: string; read: boolean };
type Out = { unread: number; items: Note[] };
type Toast = { id: number; message: string; link: string | null };

type Notifications = {
  items: Note[]; // newest first
  unread: number;
  markAllRead: () => Promise<void>;
  /** Whether the browser can show real notifications (https only) and the person has not decided yet. */
  canAsk: boolean;
  ask: () => Promise<void>;
  dismissAsk: () => void;
};

const NotificationsContext = createContext<Notifications | null>(null);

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
 * Everything the server tells the signed-in person (an order, a delivery or its undo, a payment, a pause...).
 * It asks every few seconds. A message that arrives while the app is open shows as a banner with a beep, flashes
 * the tab title, and becomes a real notification when the person allowed that (browsers offer it on https only).
 * Pages using useApi(..., { live: true }) reload quietly when something arrives.
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [items, setItems] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [canAsk, setCanAsk] = useState(false);
  const baseline = useRef<number | null>(null); // the newest id seen at the first answer; only newer ones announce
  const unseen = useRef(0);
  const baseTitle = useRef("");
  const nextToast = useRef(1);

  const announce = useCallback((n: Note) => {
    const id = nextToast.current++;
    setToasts((t) => [...t.slice(-2), { id, message: n.message, link: n.link }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 9000);
    beep();
    if (document.hidden) {
      unseen.current += 1;
      if ("Notification" in window && window.isSecureContext && Notification.permission === "granted") {
        try {
          new Notification("MILKpost", { body: n.message, tag: `milkpost-${n.id}` });
        } catch {
          /* some phones only allow notifications through a service worker */
        }
      }
    }
  }, []);

  useEffect(() => {
    baseline.current = null;
    setItems([]);
    setUnread(0);
    if (userId === null) return;

    baseTitle.current = document.title;
    let stopped = false;

    const poll = async () => {
      try {
        const d = await api<Out>("/notifications");
        if (stopped) return;
        setItems(d.items);
        setUnread(d.unread);
        const top = d.items[0]?.id ?? 0;
        if (baseline.current === null) {
          baseline.current = top; // what was already there is in the bell, not announced
          return;
        }
        const fresh = d.items.filter((i) => i.id > (baseline.current ?? 0)).reverse();
        if (fresh.length) {
          baseline.current = top;
          fresh.forEach(announce);
          window.dispatchEvent(new Event(LIVE_EVENT));
        }
      } catch {
        /* offline for a moment: try again next time */
      }
    };

    poll();
    const timer = setInterval(poll, EVERY_MS);
    const onVisible = () => {
      if (!document.hidden) {
        unseen.current = 0;
        document.title = baseTitle.current;
        poll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    // While the tab is hidden and there is news, the title alternates so it catches the eye in the tab strip.
    const flash = setInterval(() => {
      if (document.hidden && unseen.current > 0) {
        document.title = document.title.startsWith("(") ? baseTitle.current : `(${unseen.current}) New on MILKpost`;
      }
    }, 1000);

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
      document.removeEventListener("visibilitychange", onVisible);
      document.title = baseTitle.current;
    };
  }, [userId, announce]);

  const markAllRead = useCallback(async () => {
    setUnread(0);
    setItems((x) => x.map((i) => ({ ...i, read: true })));
    try {
      await api("/notifications/read", { method: "POST" });
    } catch {
      /* the next poll shows the true state */
    }
  }, []);

  const dismissAsk = useCallback(() => {
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      /* ignore */
    }
    setCanAsk(false);
  }, []);

  const ask = useCallback(async () => {
    dismissAsk();
    try {
      await Notification.requestPermission();
    } catch {
      /* ignore */
    }
  }, [dismissAsk]);

  const value = useMemo(
    () => ({ items, unread, markAllRead, canAsk, ask, dismissAsk }),
    [items, unread, markAllRead, canAsk, ask, dismissAsk],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-[76px] z-[70] flex flex-col items-center gap-2 px-4" aria-live="polite">
          {toasts.map((t) => {
            const body = (
              <>
                <Bell className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t.message}</span>
              </>
            );
            return (
              <div key={t.id} role="status"
                className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-[18px] bg-ink px-4 py-3 text-sm font-semibold text-white shadow-card">
                {t.link ? <Link href={t.link} className="flex min-w-0 flex-1 items-start gap-3">{body}</Link>
                  : <span className="flex min-w-0 flex-1 items-start gap-3">{body}</span>}
                <button type="button" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Dismiss"
                  className="-mr-1 shrink-0 rounded-full p-1 hover:bg-white/15">
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): Notifications {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
}
