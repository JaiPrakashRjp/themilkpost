"use client";

import { useMemo } from "react";
import { Banner } from "@/components/Banner";
import { CategoryTabs } from "@/components/CategoryTabs";
import { DailyCard } from "@/components/DailyCard";
import { LastOrder } from "@/components/LastOrder";
import { ProductCard } from "@/components/ProductCard";
import { Shell } from "@/components/Shell";
import { Stagger } from "@/components/Stagger";
import { useCutoff } from "@/lib/cutoff";
import { useShop } from "@/lib/shop";

export default function HomePage() {
  const { home, view, setView } = useShop();
  const cutoff = useCutoff(home.milkman.cutoff, home.milkman.open);
  const { tab, query } = view; // kept while the customer visits other pages
  const setTab = (t: string) => setView({ tab: t });
  const setQuery = (q: string) => setView({ query: q });

  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    return home.products.filter((p) => (tab === "All" || p.category === tab) &&
      (!q || `${p.brand} ${p.name} ${p.size} ${p.category}`.toLowerCase().includes(q)));
  }, [home.products, tab, query]);

  return (
    <Shell query={query} onQuery={setQuery}>
      <Stagger className="space-y-5" y={18} duration={0.5} stagger={0.06}>
        <Banner />
        <DailyCard />
        {home.last_order ? <LastOrder order={home.last_order} /> : <span hidden />}
        {home.products.length > 0 ? <CategoryTabs categories={home.categories} value={tab} onChange={setTab} /> : <span hidden />}
      </Stagger>

      {home.products.length === 0 ? (
        <p className="py-20 text-center text-sm text-slate">
          {home.milkman.shop_name} hasn&apos;t added any packets yet. Please check back soon.
        </p>
      ) : (
        <>
          <h2 id="shop" className="mb-4 mt-7 scroll-mt-28 font-display text-2xl font-semibold tracking-tight md:text-3xl">
            {tab === "All" ? "Fresh for tomorrow" : tab}
            <span className="ml-2 font-sans text-sm font-semibold text-slate">{products.length} packets</span>
          </h2>

          {products.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate">No packets match “{query}”.</p>
          ) : (
            <Stagger key={tab} className="grid grid-cols-2 gap-x-3.5 gap-y-9 sm:grid-cols-3 lg:grid-cols-4"
              y={16} duration={0.4} stagger={0.03}>
              {products.map((p) => <ProductCard key={p.id} product={p} orderingOpen={cutoff.open} />)}
            </Stagger>
          )}
        </>
      )}
    </Shell>
  );
}
