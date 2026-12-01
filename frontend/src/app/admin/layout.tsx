"use client";

import { LayoutDashboard, Package, Store } from "lucide-react";
import type { ReactNode } from "react";
import { StaffShell, type NavItem } from "@/components/StaffShell";
import { RequireRole } from "@/lib/auth";

const NAV: NavItem[] = [
  { href: "/admin", label: "Overview", Icon: LayoutDashboard },
  { href: "/admin/milkmen", label: "Milkmen", Icon: Store },
  { href: "/admin/products", label: "Packets", Icon: Package },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole role="admin">
      <StaffShell title="Admin" nav={NAV}>{children}</StaffShell>
    </RequireRole>
  );
}
