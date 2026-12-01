"use client";

import { Droplet, GlassWater, LayoutGrid, Milk, Package, Soup, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  All: LayoutGrid,
  Milk,
  Curd: Soup,
  Buttermilk: GlassWater,
  "Paneer & Butter": Package,
  Ghee: Droplet,
};

/** "All" plus the categories this milkman actually sells, as round chips. */
export function CategoryTabs({ categories, value, onChange }: {
  categories: string[];
  value: string;
  onChange: (t: string) => void;
}) {
  return (
    <div role="tablist" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1">
      {["All", ...categories].map((t) => {
        const Icon = ICONS[t] ?? Package;
        const active = t === value;
        return (
          <button key={t} type="button" role="tab" aria-selected={active} onClick={() => onChange(t)}
            className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition-colors
              focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
              active ? "bg-ink text-white" : "bg-mist text-ink hover:bg-line"}`}>
            <Icon className="h-4 w-4" />
            {t}
          </button>
        );
      })}
    </div>
  );
}
