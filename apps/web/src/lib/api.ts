/**
 * Thin client for the Northstar API (apps/api).
 *
 * The UI works in two modes:
 *  - API session: a token is stored and the profile comes from /auth/me.
 *  - Demo mode: no API running, so the local RBAC/scope constants are used.
 */

/** Build-time flag: with "1" the session cookie is used through the same-origin proxy. */
export const COOKIE_AUTH = process.env.NEXT_PUBLIC_COOKIE_AUTH === "1";
export const API_URL = COOKIE_AUTH ? "/api" : process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
export const TOKEN_KEY = "northstar-token";
/** Fixed non-secret stand-in for the token in cookie mode. Never sent as a header. */
export const COOKIE_TOKEN = "cookie-session";

export interface ApiBranch {
  id: string;
  code: string;
  name: string;
}

export interface ApiUser {
  id: string;
  email: string;
  name: string;
  roles: string[];
  permissions: string[];
  branches: ApiBranch[];
  companyWide: boolean;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: string;
  expiresAt: string;
  user: ApiUser;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The free API host sleeps: say so instead of a raw status code. */
const FRIENDLY_UNAVAILABLE = "The server may be waking up. Try again in a minute.";
const FRIENDLY_TOO_MANY = "Too many attempts. Please wait a minute and try again.";

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_URL + path, {
      method: options.method ?? "GET",
      headers: {
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...(options.token && options.token !== COOKIE_TOKEN ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch {
    // Network failure (API unreachable / offline).
    throw new ApiError(0, `Cannot reach the server. ${FRIENDLY_UNAVAILABLE}`);
  }

  if (!response.ok) {
    const friendly =
      response.status === 502 || response.status === 504
        ? FRIENDLY_UNAVAILABLE
        : response.status === 429
          ? FRIENDLY_TOO_MANY
          : undefined;
    let message = friendly ?? `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string | string[] };
      if (!friendly) {
        if (Array.isArray(payload.message)) message = payload.message.join(", ");
        else if (payload.message) message = payload.message;
      }
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function writeToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}
