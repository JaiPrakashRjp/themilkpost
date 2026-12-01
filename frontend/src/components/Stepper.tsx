"use client";

import { Minus, Plus } from "lucide-react";

export function Stepper({ qty, onAdd, onRemove, size = "md" }: {
  qty: number;
  onAdd: () => void;
  onRemove: () => void;
  size?: "sm" | "md";
}) {
  const box = size === "sm" ? "h-8 text-sm" : "h-10 text-base";
  return (
    <div className={`inline-flex items-center overflow-hidden rounded-full bg-ink text-white ${box}`}>
      <button type="button" onClick={onRemove} aria-label="One less"
        className="grid h-full w-9 place-items-center transition-colors active:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-6 text-center font-bold tabular-nums">{qty}</span>
      <button type="button" onClick={onAdd} aria-label="One more"
        className="grid h-full w-9 place-items-center transition-colors active:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
