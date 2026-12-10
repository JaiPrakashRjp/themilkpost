"use client";

import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { istDate } from "@/lib/format";

export type DayMark = {
  status: "delivered" | "missed" | "placed";
  note?: string; // a short line under the number, such as an amount
};

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/** "2026-12" shifted by some months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const thisMonth = () => istDate().slice(0, 7);

/** A month at a glance. Delivered days are green with a tick, missed days are red with a cross, days still to come are ringed. */
export function MonthCalendar({ month, onMonth, marks, selected, onSelect }: {
  month: string;
  onMonth: (month: string) => void;
  marks: Record<string, DayMark>;
  selected: string | null;
  onSelect: (date: string | null) => void;
}) {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
  const today = istDate();
  const title = new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <section className="rounded-card border border-line p-4 md:p-5" aria-label={`Calendar for ${title}`}>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold tracking-tight">{title}</h2>
        <div className="flex gap-1.5">
          <button type="button" aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}
            className="grid h-9 w-9 place-items-center rounded-full bg-mist transition-colors hover:bg-line">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))}
            className="grid h-9 w-9 place-items-center rounded-full bg-mist transition-colors hover:bg-line">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
        {WEEK.map((d, i) => (
          <span key={i} className="pb-1 text-[11px] font-bold uppercase tracking-wide text-slate">{d}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
          const mark = marks[date];
          const isSelected = selected === date;
          const base = "relative flex aspect-square flex-col items-center justify-center rounded-[12px] border-2 text-sm font-bold tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
          const look =
            mark?.status === "delivered" ? "border-[#15803d] bg-[#15803d] text-white" :
            mark?.status === "missed" ? "border-[#dc2626] bg-[#dc2626] text-white" :
            mark?.status === "placed" ? "border-dashed border-ink bg-white text-ink" :
            "border-transparent text-slate hover:bg-mist";
          return (
            <button key={date} type="button" onClick={() => onSelect(isSelected ? null : date)}
              aria-pressed={isSelected}
              aria-label={`${i + 1} ${title}${mark ? `, ${mark.status}` : ""}${date === today ? ", today" : ""}`}
              className={`${base} ${look} ${isSelected ? "ring-2 ring-ink ring-offset-2" : ""}`}>
              <span className={date === today && !mark ? "underline decoration-2 underline-offset-4" : ""}>{i + 1}</span>
              {mark?.status === "delivered" && !mark.note && <Check className="h-3 w-3" strokeWidth={3} />}
              {mark?.status === "missed" && <X className="h-3 w-3" strokeWidth={3} />}
              {mark?.note && <span className="text-[9px] font-semibold leading-none opacity-80">{mark.note}</span>}
            </button>
          );
        })}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#15803d]" /> Delivered</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#dc2626]" /> Missed</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border-2 border-dashed border-ink" /> Coming up</li>
      </ul>
    </section>
  );
}
