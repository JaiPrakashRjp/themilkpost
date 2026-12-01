"use client";

import type { ReactNode } from "react";
import { BottomNav } from "./BottomNav";
import { CartBar } from "./CartBar";
import { CartDrawer } from "./CartDrawer";
import { Header } from "./Header";

/** Header, bottom nav and cart around every customer page. Pass query/onQuery to show the search bar. */
export function Shell({ children, query, onQuery }: {
  children: ReactNode;
  query?: string;
  onQuery?: (q: string) => void;
}) {
  return (
    <>
      <Header query={query} onQuery={onQuery} />
      <main className="mx-auto max-w-6xl px-4 pb-40 pt-4 md:pb-16">{children}</main>
      <CartBar />
      <BottomNav />
      <CartDrawer />
    </>
  );
}
