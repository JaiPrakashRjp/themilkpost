"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, getToken, setToken, TOKEN_KEY } from "./api";
import type { CodeSent, Role, User } from "./types";

type Session = { access_token: string; user: User };

type Auth = {
  user: User | null;
  ready: boolean; // false until we know whether a saved session is still valid
  login: (phone: string, password: string) => Promise<User>;
  /** Step 1 of sign-up: the server emails a code. Nothing is created yet. */
  startRegister: (data: { name: string; phone: string; email: string; password: string; milkman_id: number }) => Promise<CodeSent>;
  /** Step 2: the right code creates the account and signs the customer in. */
  verifyRegister: (email: string, code: string) => Promise<User>;
  /** Replaces the signed-in person's details, for example after an email is added. */
  setUser: (user: User) => void;
  logout: () => void;
};

const AuthContext = createContext<Auth | null>(null);

export const homeFor = (role: Role): string =>
  role === "admin" ? "/admin" : role === "milkman" ? "/milkman" : "/";

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  // On open: check the saved sign-in and renew it, so it lasts until the person logs out.
  useEffect(() => {
    if (!getToken()) {
      setReady(true);
      return;
    }
    api<Session>("/auth/refresh", { method: "POST" })
      .then((s) => {
        setToken(s.access_token);
        setUser(s.user);
      })
      .catch((e) => {
        // Only a rejected sign-in ends the session. A dropped connection keeps it, and the next open retries.
        if (e instanceof ApiError && e.status === 401) setToken(null);
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener("auth:expired", expired);
    return () => window.removeEventListener("auth:expired", expired);
  }, []);

  // Other browser tabs: logging out there logs out here, and signing in there signs in here.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== TOKEN_KEY) return;
      if (!getToken()) {
        setUser(null);
      } else {
        api<User>("/auth/me").then(setUser).catch(() => undefined);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const start = useCallback((s: Session) => {
    setToken(s.access_token);
    setUser(s.user);
    return s.user;
  }, []);

  const login = useCallback(
    async (phone: string, password: string) => start(await api<Session>("/auth/login", { body: { phone, password } })),
    [start],
  );

  const startRegister = useCallback(
    (data: { name: string; phone: string; email: string; password: string; milkman_id: number }) =>
      api<CodeSent>("/auth/register/start", { body: data }),
    [],
  );

  const verifyRegister = useCallback(
    async (email: string, code: string) => start(await api<Session>("/auth/register/verify", { body: { email, code } })),
    [start],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    router.replace("/login");
  }, [router]);

  return <AuthContext.Provider value={{ user, ready, login, startRegister, verifyRegister, setUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Shows its children only to one role. Everyone else is sent to the sign-in page or to their own home. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace("/login");
    else if (user.role !== role) router.replace(homeFor(user.role));
  }, [ready, user, role, router]);

  if (!ready || !user || user.role !== role) {
    return <div className="grid min-h-dvh place-items-center text-sm text-slate">Loading…</div>;
  }
  return <>{children}</>;
}
