import type { ReactNode } from "react";
import type { OrderStatus } from "@/lib/types";

export const inputCls =
  "w-full rounded-[12px] border-2 border-line bg-white px-4 py-3 text-sm outline-none transition-colors " +
  "focus:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
// The fill-sweep and press behaviour live in globals.css (.btn).
export const btnPrimary = "btn btn-primary px-6 py-3 text-sm";
export const btnGhost = "btn btn-ghost px-5 py-2.5 text-sm";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-line bg-white p-4 ${className}`}>{children}</div>;
}

export function Field({ label, children, hint, className = "" }: {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate">{hint}</span>}
    </label>
  );
}

export function ErrorNote({ message, onRetry, className = "" }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={`rounded-[12px] border-2 border-ink px-4 py-3 text-sm ${className}`}>
      <p className="font-semibold">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-xs font-bold underline">Try again</button>
      )}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <p className="py-16 text-center text-sm text-slate">{label}</p>;
}

/** The page heading: the display serif gives each screen its voice. */
export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight md:text-4xl">{children}</h1>
      {sub && <p className="mt-1 text-sm text-slate">{sub}</p>}
    </div>
  );
}

const STATUS: Record<OrderStatus, string> = {
  placed: "border border-ink text-ink",
  delivered: "bg-ink text-white",
  missed: "bg-mist text-slate line-through",
  cancelled: "bg-mist text-slate",
};

export function StatusChip({ status }: { status: OrderStatus }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${STATUS[status]}`}>{status}</span>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-card border border-line p-4">
      <p className="text-xs font-semibold text-slate">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
    </div>
  );
}
