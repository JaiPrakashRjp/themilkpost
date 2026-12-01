"use client";

import { Timer } from "lucide-react";
import { useCutoff } from "@/lib/cutoff";
import { useShop } from "@/lib/shop";
import { HeroVisual } from "./HeroVisual";

/** The home banner: the promise and the order deadline on the left, a picture area on the right. */
export function Banner() {
  const { home } = useShop();
  const milkman = home.milkman;
  const cutoff = useCutoff(milkman.cutoff, milkman.open);

  return (
    <section className="overflow-hidden rounded-sheet bg-ink text-white">
      <div className="grid md:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col justify-center px-6 pb-6 pt-8 md:px-12 md:py-14">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/60">Delivered by {milkman.shop_name}</p>
          <h1 className="mt-3 font-display text-[2.2rem] font-semibold leading-[1.04] tracking-tight md:text-[3.4rem]">
            Fresh milk, at your door <em className="font-medium">by morning.</em>
          </h1>
          <p className="mt-3 max-w-md text-sm text-white/70 md:text-base">
            Order today, and it arrives tomorrow morning.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a href="#shop" className="btn btn-ghost px-6 py-3 text-sm">Shop now</a>
            <p className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold ${
              cutoff.open ? "bg-white/10 text-white" : "bg-white/10 text-white/80"}`}>
              <Timer className="h-4 w-4" />
              {cutoff.open
                ? `Order before ${cutoff.label}${cutoff.remaining ? ` · ${cutoff.remaining}` : ""}`
                : `Ordering closed at ${cutoff.label}`}
            </p>
          </div>
        </div>

        <div className="relative min-h-[260px] md:min-h-[400px]">
          <HeroVisual products={home.products} />
        </div>
      </div>
    </section>
  );
}
