"use client";

import { IndianRupee, Package, Settings, Truck, Users } from "lucide-react";
import type { ReactNode } from "react";
import { LiveAlerts } from "@/components/LiveAlerts";
import { StaffShell, type NavItem } from "@/components/StaffShell";
import { RequireRole } from "@/lib/auth";

const NAV: NavItem[] = [
  { href: "/milkman", label: "Deliveries", Icon: Truck },
  { href: "/milkman/catalog", label: "Packets", Icon: Package },
  { href: "/milkman/customers", label: "Customers", Icon: Users },
  { href: "/milkman/earnings", label: "Earnings", Icon: IndianRupee },
  { href: "/milkman/settings", label: "Settings", Icon: Settings },
];

export default function MilkmanLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole role="milkman">
      <StaffShell title="Milkman" nav={NAV}>{children}</StaffShell>
      <LiveAlerts role="milkman" />
    </RequireRole>
  );
}
