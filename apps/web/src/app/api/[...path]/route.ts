import type { NextRequest } from "next/server";
import {
  buildClearSessionCookie,
  buildUpstreamUrl,
  checkPathSegments,
  downstreamResponseHeaders,
  originAllowed,
  readCookie,
  rewriteLoginResponse,
  sessionCookieName,
  upstreamRequestHeaders,
} from "@/lib/api-proxy";

export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 55_000;
const BODYLESS_METHODS = new Set(["GET", "HEAD"]);

interface Context {
  params: Promise<{ path: string[] }>;
}

/**
 * Same-origin proxy to the Northstar API. With NEXT_PUBLIC_COOKIE_AUTH=1 the
 * session lives in an httpOnly cookie on this origin; otherwise it is a plain
 * pass-through and the browser keeps using bearer tokens. The upstream host
 * is fixed server-side and the client only supplies validated segments.
 */
async function proxy(request: NextRequest, context: Context): Promise<Response> {
  const { path } = await context.params;
  if (checkPathSegments(path) !== null) {
    return Response.json({ message: "Invalid path" }, { status: 400 });
  }

  const base = process.env.API_UPSTREAM_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!base) {
    return Response.json({ message: "API upstream is not configured" }, { status: 500 });
  }

  const cookieMode = process.env.NEXT_PUBLIC_COOKIE_AUTH === "1";
  const isHttps =
    request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const route = path.join("/");
  const isLogin = route === "auth/login";
  const isLogout = route === "auth/logout";
  const isPasswordRoute = isLogin || route === "auth/forgot-password" || route === "auth/reset-password";
  const sessionToken = cookieMode ? readCookie(request.headers.get("cookie"), sessionCookieName(isHttps)) : null;

  if (cookieMode && !originAllowed(request.method, request.headers.get("origin"), request.nextUrl.origin)) {
    return Response.json({ message: "Cross-origin request rejected" }, { status: 403 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  const hasBody = !BODYLESS_METHODS.has(request.method);
  try {
    const upstream = await fetch(buildUpstreamUrl(base, path, request.nextUrl.search), {
      method: request.method,
      headers: upstreamRequestHeaders(request.headers, process.env.PROXY_SHARED_SECRET, sessionToken),
      body: hasBody ? request.body : undefined,
      redirect: "manual",
      signal: controller.signal,
      ...(hasBody ? { duplex: "half" } : {}),
    } as RequestInit);

    const headers = downstreamResponseHeaders(upstream.headers);

    if (cookieMode && isLogin) {
      const { body, setCookie } = rewriteLoginResponse(
        upstream.status,
        upstream.headers.get("content-type"),
        await upstream.text(),
        isHttps
      );
      if (setCookie) headers.append("set-cookie", setCookie);
      return new Response(body, { status: upstream.status, headers });
    }

    if (cookieMode && isLogout) {
      // The cookie is cleared whatever the upstream answered.
      headers.append("set-cookie", buildClearSessionCookie(isHttps));
    } else if (cookieMode && upstream.status === 401 && sessionToken && !isPasswordRoute) {
      // The session expired or was revoked: reset the browser state too.
      headers.append("set-cookie", buildClearSessionCookie(isHttps));
    }

    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    if (cookieMode && isLogout) {
      const headers = downstreamResponseHeaders(new Headers());
      headers.append("set-cookie", buildClearSessionCookie(isHttps));
      return controller.signal.aborted
        ? new Response(JSON.stringify({ message: "The API did not respond in time" }), { status: 504, headers })
        : new Response(JSON.stringify({ message: "The API is unavailable" }), { status: 502, headers });
    }
    if (controller.signal.aborted) {
      return Response.json({ message: "The API did not respond in time" }, { status: 504 });
    }
    return Response.json({ message: "The API is unavailable" }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}

export function GET(request: NextRequest, context: Context) {
  return proxy(request, context);
}

export function HEAD(request: NextRequest, context: Context) {
  return proxy(request, context);
}

export function POST(request: NextRequest, context: Context) {
  return proxy(request, context);
}

export function PATCH(request: NextRequest, context: Context) {
  return proxy(request, context);
}

export function PUT(request: NextRequest, context: Context) {
  return proxy(request, context);
}

export function DELETE(request: NextRequest, context: Context) {
  return proxy(request, context);
}
