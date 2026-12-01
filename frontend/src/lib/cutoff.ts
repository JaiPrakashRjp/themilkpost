"use client";

import { useEffect, useState } from "react";

/** Minutes since midnight in Indian time, the clock the milkman's cutoff is set against. */
function istMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (get("hour") % 24) * 60 + get("minute");
}

/** Whether orders for tomorrow are still open for a cutoff given as "HH:mm". The server makes the final call. */
export function useCutoff(cutoff: string, serverOpen = true) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(istMinutes());
    const timer = setInterval(() => setNow(istMinutes()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const [h, m] = cutoff.split(":").map(Number);
  const label = `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  // Before the first client render the time is unknown, so trust what the server said.
  if (now === null) return { open: serverOpen, label, remaining: "" };

  // 12:00 AM means the end of the day (midnight), not the start of it.
  const target = h * 60 + m === 0 ? 24 * 60 : h * 60 + m;
  const minutes = target - now;
  if (minutes <= 0) return { open: false, label, remaining: "" };
  const remaining = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m left` : `${minutes}m left`;
  return { open: true, label, remaining };
}
