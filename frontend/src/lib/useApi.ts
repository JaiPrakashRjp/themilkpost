"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";

/** Loads a GET endpoint. Pass null to wait. reload() fetches again; setData() updates the copy in place. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (path === null) return;
    const id = ++latest.current;
    setLoading(true);
    try {
      const result = await api<T>(path);
      if (id === latest.current) {
        setData(result);
        setError(null);
      }
    } catch (e) {
      if (id === latest.current) setError(errorText(e));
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

  return { data, error, loading, reload: load, setData };
}
