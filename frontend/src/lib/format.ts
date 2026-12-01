export const BRAND = "The Milk Post";

// Shown in the cart so the total adds up. The backend decides the real amount.
export const PLATFORM_FEE = 0.5;

export const rupees = (n: number) =>
  `₹${Number.isInteger(n) ? n.toLocaleString("en-IN") : n.toFixed(2)}`;

export function fmtDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Today (0) or tomorrow (1) in Indian time as YYYY-MM-DD, whatever the device's timezone is. */
export function istDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}
