"use client";

import { LogOut, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { Logo } from "./Logo";
import { NotificationBell } from "./NotificationBell";

export type NavItem = { href: string; label: string; Icon: LucideIcon };

/** Frame for the milkman and admin areas: top bar and nav on desktop, bottom nav on phones. */
export function StaffShell({ title, nav, children }: { title: string; nav: NavItem[]; children: ReactNode }) {
  const { user, logout } = useAuth();
  const path = usePathname();
  // "/milkman" must only match itself, while "/milkman/catalog/..." keeps "Catalog" lit.
  const isActive = (href: string) => (nav[0].href === href ? path === href : path.startsWith(href));

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Logo />
          <span className="rounded-full bg-ink px-3 py-1 text-xs font-bold text-white">{title}</span>
          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href}
                className={`rounded-lg px-3 py-2 text-sm font-semibold hover:bg-mist ${isActive(n.href) ? "bg-mist" : "text-slate"}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm font-semibold sm:block">{user?.name}</span>
            <NotificationBell />
            <button type="button" onClick={logout} aria-label="Sign out"
              className="grid h-10 w-10 place-items-center rounded-full bg-mist"><LogOut className="h-5 w-5" /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 md:pb-16">{children}</main>

      <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white md:hidden">
        <ul className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <li key={href}>
                <Link href={href}
                  className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${active ? "text-ink" : "text-slate"}`}>
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.6 : 2} />
                  {label}
                  <span className={`h-0.5 w-6 rounded-full ${active ? "bg-ink" : "bg-transparent"}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
