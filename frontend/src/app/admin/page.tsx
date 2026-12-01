"use client";

import Link from "next/link";
import { ErrorNote, Loading, Stat } from "@/components/ui";
import { rupees } from "@/lib/format";
import { useApi } from "@/lib/useApi";

type Overview = {
  milkmen: number; customers: number; orders_today: number; orders_tomorrow: number; orders_total: number;
  delivered_orders: number; platform_fee_earned: number; platform_fee_pending: number;
};

export default function AdminOverviewPage() {
  const ov = useApi<Overview>("/admin/overview");
  const d = ov.data;

  return (
    <>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">Overview</h1>
      {ov.loading && !d && <Loading />}
      {ov.error && <div className="mt-4"><ErrorNote message={ov.error} onRetry={ov.reload} /></div>}

      {d && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Milkmen" value={d.milkmen} />
            <Stat label="Customers" value={d.customers} />
            <Stat label="Orders for today" value={d.orders_today} />
            <Stat label="Orders for tomorrow" value={d.orders_tomorrow} />
            <Stat label="All orders" value={d.orders_total} />
            <Stat label="Delivered" value={d.delivered_orders} />
            <Stat label="Platform fee earned" value={rupees(d.platform_fee_earned)} />
            <Stat label="Fee on open orders" value={rupees(d.platform_fee_pending)} />
          </div>
          <p className="mt-4 text-xs text-slate">
            The platform fee is ₹0.50 on every order. It counts as earned once the milkman marks the order delivered.
          </p>
          <Link href="/admin/milkmen" className="btn btn-primary mt-6 inline-block px-6 py-3 text-sm">
            View all milkmen
          </Link>
        </>
      )}
    </>
  );
}
