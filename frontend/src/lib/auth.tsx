"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getToken, setToken } from "./api";
import type { Role, User } from "./types";

type Session = { access_token: string; user: User };

type Auth = {
  user: User | null;
  ready: boolean; // false until we know whether a saved session is still valid
  login: (phone: string, password: string) => Promise<User>;
  register: (data: { name: string; phone: string; password: string; milkman_id: number }) => Promise<User>;
  logout: () => void;
};

const AuthContext = createContext<Auth | null>(null);

export const homeFor = (role: Role): string =>
  role === "admin" ? "/admin" : role === "milkman" ? "/milkman" : "/";

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      setReady(true);
      return;
    }
    api<User>("/auth/me")
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener("auth:expired", expired);
    return () => window.removeEventListener("auth:expired", expired);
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

  const register = useCallback(
    async (data: { name: string; phone: string; password: string; milkman_id: number }) =>
      start(await api<Session>("/auth/register", { body: data })),
    [start],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    router.replace("/login");
  }, [router]);

  return <AuthContext.Provider value={{ user, ready, login, register, logout }}>{children}</AuthContext.Provider>;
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
    return <div className="grid min-h-screen place-items-center text-sm text-slate">Loading…</div>;
  }
  return <>{children}</>;
}
