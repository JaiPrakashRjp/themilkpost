"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";

/** Fired by the live alerts when something changed on the server (a new order, a cancelled one, a payment). */
export const LIVE_EVENT = "live:changed";

/**
 * Loads a GET endpoint. Pass null to wait. reload() fetches again; setData() updates the copy in place.
 * With { live: true } the data also quietly reloads when the live alerts see a change and when the person comes
 * back to the tab, with no loading flicker.
 */
export function useApi<T>(path: string | null, options: { live?: boolean } = {}) {
  const live = options.live ?? false;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const latest = useRef(0);

  const load = useCallback(async (silent = false) => {
    if (path === null) return;
    const id = ++latest.current;
    if (!silent) setLoading(true);
    try {
      const result = await api<T>(path);
      if (id === latest.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (id === latest.current && !silent) setError(errorText(e)); // a failed quiet refresh keeps what is on screen
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
    return () => {
      latest.current++; // ignore a response that arrives after the page changed
    };
  }, [load]);

  useEffect(() => {
    if (!live) return;
    const quiet = () => {
      if (document.visibilityState === "visible") load(true);
    };
    window.addEventListener(LIVE_EVENT, quiet);
    document.addEventListener("visibilitychange", quiet);
    window.addEventListener("focus", quiet);
    return () => {
      window.removeEventListener(LIVE_EVENT, quiet);
      document.removeEventListener("visibilitychange", quiet);
      window.removeEventListener("focus", quiet);
    };
  }, [live, load]);

  const reload = useCallback(() => load(), [load]);
  return { data, error, loading, reload, setData };
}
