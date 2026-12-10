"use client";

import { Bell, BellOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { fmtDateTime } from "@/lib/format";
import { useNotifications } from "@/lib/notifications";

function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDateTime(iso);
}

/** The bell in the top bar: a count of what is new, and a list of everything the person has been told. */
export function NotificationBell() {
  const { items, unread, markAllRead, canAsk, ask, dismissAsk } = useNotifications();
  const [open, setOpen] = useState(false);
  const [seenIds, setSeenIds] = useState<Set<number>>(new Set()); // what was new when the list was opened
  const box = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    if (unread > 0) markAllRead();
  };

  const toggle = () => {
    if (open) {
      close();
    } else {
      setSeenIds(new Set(items.filter((i) => !i.read).map((i) => i.id)));
      setOpen(true);
    }
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("touchstart", away);
      document.removeEventListener("keydown", esc);
    };
    // close() reads the latest unread count each time the effect re-runs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, unread]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="true"
        aria-label={unread > 0 ? `Notifications, ${unread} new` : "Notifications"}
        className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mist">
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications"
          className="fixed inset-x-3 top-[68px] z-[60] max-h-[70dvh] overflow-y-auto overscroll-contain rounded-card border border-line bg-white shadow-card md:absolute md:inset-x-auto md:right-0 md:top-12 md:w-[24rem]">
          <div className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-4 py-3">
            <h2 className="font-display text-xl font-semibold">Notifications</h2>
            <button type="button" onClick={close} className="text-xs font-bold underline underline-offset-4">Close</button>
          </div>
          {canAsk && (
            <div className="flex items-center gap-3 border-b border-line bg-mist px-4 py-3 text-sm">
              <span className="min-w-0 flex-1 font-semibold">Get alerts even when this tab is in the background.</span>
              <button type="button" onClick={ask} className="shrink-0 rounded-full bg-ink px-4 py-1.5 text-xs font-bold text-white">
                Turn on
              </button>
              <button type="button" onClick={dismissAsk} aria-label="Not now" className="shrink-0 text-xs font-bold underline underline-offset-4">
                Not now
              </button>
            </div>
          )}
          {items.length === 0 ? (
            <div className="grid place-items-center gap-2 px-6 py-12 text-center text-sm text-slate">
              <BellOff className="h-6 w-6" aria-hidden="true" />
              Nothing yet. Orders, deliveries and payments will show up here.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {items.map((n) => {
                const fresh = seenIds.has(n.id);
                const row = (
                  <>
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${fresh ? "bg-ink" : "bg-transparent"}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm leading-snug ${fresh ? "font-bold" : "font-medium"}`}>{n.message}</span>
                      <span className="mt-0.5 block text-xs text-slate">{ago(n.created_at)}</span>
                    </span>
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.link ? (
                      <Link href={n.link} onClick={close} className="flex items-start gap-3 px-4 py-3 hover:bg-mist">{row}</Link>
                    ) : (
                      <div className="flex items-start gap-3 px-4 py-3">{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
