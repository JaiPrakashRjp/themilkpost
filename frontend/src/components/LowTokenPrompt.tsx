"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { rupees } from "@/lib/format";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";

const LOW_TOKENS = 200; // the backend's LOW_TOKENS
const EVERY_MS = 8 * 60 * 60 * 1000; // at most once in 8 hours
const KEY = "milkpost.lowTokens.shownAt";
let shownThisVisit = false; // covers a browser that blocks storage: then it shows once per visit instead

/** When the app opens with 200 tokens or fewer, asks the customer to add money. At most once every 8 hours. */
export function LowTokenPrompt() {
  const { cart } = useShop();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    // Only when the app is opened: later changes in the balance (after an order) do not trigger it.
    if (shownThisVisit || cart.balance > LOW_TOKENS || path.startsWith("/wallet")) return;
    try {
      const last = Number(localStorage.getItem(KEY) ?? 0);
      if (Date.now() - last < EVERY_MS) return;
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* storage blocked: fall through and show it once */
    }
    shownThisVisit = true;
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useGSAP(() => {
    if (!open || !panel.current || !motionOk()) return;
    gsap.fromTo(panel.current, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: "expo.out" });
  }, { dependencies: [open] });

  if (!open) return null;
  const empty = cart.balance <= 0;
  return (
    <div className="fixed inset-0 z-[65] grid items-end bg-black/50 md:place-items-center" onClick={() => setOpen(false)}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="low-tokens-title"
        className="rounded-t-sheet bg-white p-6 text-center md:w-[400px] md:rounded-sheet" onClick={(e) => e.stopPropagation()}>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-ink text-white"><Wallet className="h-6 w-6" /></span>
        <h2 id="low-tokens-title" className="mt-4 font-display text-2xl font-semibold tracking-tight">
          {empty ? "You have no tokens" : "Your tokens are running low"}
        </h2>
        <p className="mt-1 text-sm text-slate">
          {empty ? "Add money so your orders and daily supply can go through." :
            `You have ${rupees(cart.balance)} left. Add money so your orders and daily supply do not stop.`}
        </p>
        <Link ref={primary} href="/wallet" onClick={() => setOpen(false)} className="btn btn-primary mt-5 block w-full py-3.5 text-sm">
          Add money
        </Link>
        <button type="button" onClick={() => setOpen(false)} className="mt-2 w-full py-2.5 text-sm font-bold text-slate">
          Maybe later
        </button>
      </div>
    </div>
  );
}
