"use client";

import gsap from "gsap";
import { Search, ShoppingBag, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { motionOk } from "@/lib/motion";
import { useShop } from "@/lib/shop";
import { Logo } from "./Logo";
import { NotificationBell } from "./NotificationBell";
import { MilkmanPicker } from "./MilkmanPicker";

export const NAV = [
  { href: "/", label: "Home" },
  { href: "/orders", label: "My Orders" },
  { href: "/wallet", label: "Wallet" },
  { href: "/profile", label: "Profile" },
];

export function Header({ query, onQuery }: { query?: string; onQuery?: (q: string) => void }) {
  const { cart, openCart } = useShop();
  const path = usePathname();
  const badge = useRef<HTMLSpanElement>(null);
  const before = useRef(cart.item_count);

  // The count pops when something is added (0.3s, starts slightly large and settles).
  useEffect(() => {
    if (cart.item_count > before.current && badge.current && motionOk()) {
      gsap.fromTo(badge.current, { scale: 1.35 }, { scale: 1, duration: 0.3, ease: "back.out(2)" });
    }
    before.current = cart.item_count;
  }, [cart.item_count]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href="/" aria-label="Home" className="shrink-0">
          <Logo className="hidden sm:inline-flex" />
          <span className="sm:hidden"><Logo /></span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href}
              className={`rounded-lg px-3 py-2 text-sm font-semibold hover:bg-mist ${
                path === n.href ? "bg-mist" : "text-slate"}`}>
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-2">
          <MilkmanPicker />
          <NotificationBell />
          <button type="button" onClick={openCart} aria-label={`Cart, ${cart.item_count} items`}
            className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mist">
            <ShoppingBag className="h-5 w-5" />
            {cart.item_count > 0 && (
              <span ref={badge} className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-white">
                {cart.item_count}
              </span>
            )}
          </button>
          <Link href="/profile" aria-label="Profile"
            className="hidden h-10 w-10 shrink-0 place-items-center rounded-full bg-mist sm:grid">
            <User className="h-5 w-5" />
          </Link>
        </div>
      </div>

      {onQuery && (
        <div className="mx-auto max-w-6xl px-4 pb-3">
          <label className="flex items-center gap-3 rounded-full border-2 border-line bg-mist px-4 py-2.5 transition-colors focus-within:border-ink focus-within:bg-white">
            <Search className="h-5 w-5 shrink-0" />
            <input value={query ?? ""} onChange={(e) => onQuery(e.target.value)}
              placeholder="Search milk, curd, paneer…" className="w-full bg-transparent text-sm outline-none placeholder:text-slate" />
          </label>
        </div>
      )}
    </header>
  );
}
