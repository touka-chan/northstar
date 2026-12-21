"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { can as canDo, PERSONAS, type Permission, type Persona, type Role } from "@/lib/access";
import { ApiError, apiFetch, COOKIE_AUTH, COOKIE_TOKEN, readToken, writeToken, type ApiUser, type LoginResponse } from "@/lib/api";

export type ApiStatus = "checking" | "online" | "offline";

export interface SignInResult {
  ok: boolean;
  /** True when the API could not be reached (network failure). */
  offline?: boolean;
  /** HTTP status of the failure; 0 means the server was unreachable. */
  status?: number;
  error?: string;
}

interface SessionValue {
  role: Role;
  persona: Persona;
  /** The real role name from the API profile, or the demo persona label without an API. */
  roleLabel: string;
  setRole: (role: Role) => void;
  can: (permission: Permission) => boolean;
  /** The signed-in API profile, or null in demo mode. */
  apiUser: ApiUser | null;
  /** Bearer token for the API, or null in demo mode. */
  token: string | null;
  apiStatus: ApiStatus;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  /** Re-fetches /auth/me (e.g. after a branch grant changes assignments). No-op in demo mode. */
  refreshUser: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);
const ROLE_KEY = "northstar-role";

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");

function roleFromApi(user: ApiUser): Role {
  const match = user.roles.find((entry) => entry in PERSONAS);
  return (match as Role | undefined) ?? "Purchasing Officer";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>("Purchasing Officer");
  const [apiUser, setApiUser] = useState<ApiUser | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");

  // Demo mode only: remember the last local role.
  useEffect(() => {
    if (COOKIE_AUTH || readToken()) return;
    try {
      const saved = window.localStorage.getItem(ROLE_KEY) as Role | null;
      if (saved && saved in PERSONAS) setRoleState(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  // Cookie mode: the httpOnly cookie is the session; drop any legacy token.
  useEffect(() => {
    if (!COOKIE_AUTH) return;
    writeToken(null);
    let cancelled = false;
    apiFetch<ApiUser>("/auth/me")
      .then((user) => {
        if (cancelled) return;
        setTokenState(COOKIE_TOKEN);
        setApiUser(user);
        setRoleState(roleFromApi(user));
        setApiStatus("online");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setTokenState(null);
        if (error instanceof ApiError && error.status === 401) {
          setApiStatus("online");
        } else {
          setApiStatus("offline");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Resume an API session when a token is stored.
  useEffect(() => {
    if (COOKIE_AUTH) return;
    const stored = readToken();
    setTokenState(stored);
    if (!stored) {
      setApiStatus("online");
      return;
    }
    let cancelled = false;
    apiFetch<ApiUser>("/auth/me", { token: stored })
      .then((user) => {
        if (cancelled) return;
        setApiUser(user);
        setRoleState(roleFromApi(user));
        setApiStatus("online");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          writeToken(null);
          setApiStatus("online");
        } else {
          setApiStatus("offline");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setRole = useCallback((next: Role) => {
    setRoleState(next);
    try {
      window.localStorage.setItem(ROLE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    try {
      const result = await apiFetch<LoginResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      if (COOKIE_AUTH) {
        setTokenState(COOKIE_TOKEN);
        setApiUser(result.user ?? (await apiFetch<ApiUser>("/auth/me")));
      } else {
        writeToken(result.accessToken);
        setTokenState(result.accessToken);
        setApiUser(result.user);
      }
      setRoleState(roleFromApi(result.user));
      setApiStatus("online");
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiError) {
        // Only a genuine answer from the API means it is online: a network
        // failure (0) or a sleeping/unavailable gateway (502/504) does not.
        const unreachable = error.status === 0 || error.status === 502 || error.status === 504;
        setApiStatus(unreachable ? "offline" : "online");
        return { ok: false, error: error.message, status: error.status, offline: error.status === 0 };
      }
      setApiStatus("offline");
      return { ok: false, offline: true };
    }
  }, []);

  const signOut = useCallback(async () => {
    if (COOKIE_AUTH) {
      try {
        await apiFetch("/auth/logout", { method: "POST" });
      } catch {
        /* best effort: clear locally anyway */
      }
    } else {
      const token = readToken();
      if (token) {
        try {
          await apiFetch("/auth/logout", { method: "POST", token });
        } catch {
          /* best effort: clear locally anyway */
        }
      }
    }
    writeToken(null);
    setTokenState(null);
    try {
      window.localStorage.removeItem(ROLE_KEY);
    } catch {
      /* storage unavailable */
    }
    setApiUser(null);
    setRoleState("Purchasing Officer");
  }, []);

  const refreshUser = useCallback(async () => {
    const current = readToken();
    const activeToken = COOKIE_AUTH ? token : current;
    if (!activeToken) return;
    try {
      const user = await apiFetch<ApiUser>("/auth/me", { token: activeToken });
      setApiUser(user);
      setRoleState(roleFromApi(user));
    } catch {
      /* best effort: keep the current profile */
    }
  }, [token]);

  const can = useCallback(
    (permission: Permission) =>
      apiUser ? apiUser.permissions.includes(permission) : canDo(role, permission),
    [apiUser, role]
  );

  const persona = useMemo<Persona>(() => {
    if (apiUser) {
      const apiRole = roleFromApi(apiUser);
      return {
        role: apiRole,
        name: apiUser.name,
        initials: initialsOf(apiUser.name),
        title: apiRole,
        email: apiUser.email,
      };
    }
    return PERSONAS[role];
  }, [apiUser, role]);

  // With an API profile, show the role names the API reports (a custom role is
  // not in the demo persona table); demo mode keeps the persona label.
  const roleLabel = apiUser ? apiUser.roles.join(", ") || persona.role : persona.role;

  const value = useMemo<SessionValue>(
    () => ({ role, persona, roleLabel, setRole, can, apiUser, token, apiStatus, signIn, signOut, refreshUser }),
    [role, persona, roleLabel, setRole, can, apiUser, token, apiStatus, signIn, signOut, refreshUser]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}
