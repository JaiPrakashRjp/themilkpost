"use client";

import { ClipboardList, Home, User, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/orders", label: "My Orders", Icon: ClipboardList },
  { href: "/wallet", label: "Wallet", Icon: Wallet },
  { href: "/profile", label: "Profile", Icon: User },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white md:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {ITEMS.map(({ href, label, Icon }) => {
          const active = path === href;
          return (
            <li key={href}>
              <Link href={href}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${
                  active ? "text-ink" : "text-slate"}`}>
                <Icon className="h-5 w-5" strokeWidth={active ? 2.6 : 2} />
                {label}
                <span className={`h-0.5 w-6 rounded-full ${active ? "bg-ink" : "bg-transparent"}`} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
