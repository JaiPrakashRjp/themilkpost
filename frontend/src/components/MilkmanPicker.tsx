"use client";

import { Check, ChevronDown, Store } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { useShop } from "@/lib/shop";
import type { MilkmanChoice } from "@/lib/types";

/** Shows who the customer buys from, and lets them tie up with another milkman (name and mobile number). */
export function MilkmanPicker() {
  const { home, cart, changeMilkman, notify } = useShop();
  const milkman = home.milkman;
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<MilkmanChoice[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    if (!options) api<MilkmanChoice[]>("/public/milkmen").then(setOptions).catch((e) => notify(errorText(e)));
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, options, notify]);

  const choose = async (id: number) => {
    if (id === milkman.id) return setOpen(false);
    if (cart.item_count > 0 &&
      !window.confirm("Switching milkman will empty your cart because prices differ. Continue?")) return;
    try {
      await changeMilkman(id);
      setOpen(false);
    } catch (e) {
      notify(errorText(e));
    }
  };

  return (
    <div ref={ref} className="relative min-w-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}
        className="flex max-w-full items-center gap-2 rounded-xl px-2 py-1 text-left hover:bg-mist">
        <Store className="h-5 w-5 shrink-0" />
        <span className="min-w-0">
          <span className="block text-[11px] leading-none text-slate">Delivering from</span>
          <span className="flex items-center gap-1 text-sm font-bold leading-tight">
            <span className="truncate">{milkman.shop_name}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
          </span>
        </span>
      </button>

      {open && (
        <ul role="listbox"
          className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[85vw] overflow-hidden rounded-card border border-line bg-white shadow-card sm:left-0 sm:right-auto">
          {!options && <li className="px-4 py-3 text-sm text-slate">Loading…</li>}
          {options?.map((m) => (
            <li key={m.id} role="option" aria-selected={m.id === milkman.id}>
              <button type="button" onClick={() => choose(m.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-mist">
                <span>
                  <span className="block text-sm font-bold">{m.shop_name}</span>
                  <span className="block text-xs text-slate">{m.name} · +91 {m.phone}</span>
                </span>
                {m.id === milkman.id && <Check className="h-4 w-4" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
