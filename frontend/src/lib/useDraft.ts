"use client";

import { useCallback, useEffect, useState } from "react";

const PREFIX = "milkman.draft."; // api.ts removes every key with this prefix when the person signs out

/** Like useState, but the value survives switching tabs, reloads and closing the browser, until sign-out. */
export function useDraft<T>(key: string, initial: T): [T, (v: T) => void, () => void] {
  const [value, setValue] = useState<T>(initial);

  // Read after mount, so the first render matches the server's.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PREFIX + key);
      if (saved !== null) setValue(JSON.parse(saved) as T);
    } catch {
      /* storage blocked or unreadable: start fresh */
    }
  }, [key]);

  const set = useCallback((v: T) => {
    setValue(v);
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(v));
    } catch {
      /* storage full or blocked: the value still works, it just isn't kept */
    }
  }, [key]);

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* nothing to do */
    }
  }, [key]);

  return [value, set, clear];
}
