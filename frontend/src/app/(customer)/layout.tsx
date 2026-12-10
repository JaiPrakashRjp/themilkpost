import type { ReactNode } from "react";
import { LowTokenPrompt } from "@/components/LowTokenPrompt";
import { RequireRole } from "@/lib/auth";
import { ShopProvider } from "@/lib/shop";

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <RequireRole role="customer">
      <ShopProvider>
        {children}
        <LowTokenPrompt />
      </ShopProvider>
    </RequireRole>
  );
}
