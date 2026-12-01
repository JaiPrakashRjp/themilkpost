import type { ReactNode } from "react";
import { RequireRole } from "@/lib/auth";
import { ShopProvider } from "@/lib/shop";

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole role="customer">
      <ShopProvider>{children}</ShopProvider>
    </RequireRole>
  );
}
