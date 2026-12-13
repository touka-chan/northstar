import type { NextRequest } from "next/server";
import {
  buildUpstreamUrl,
  checkPathSegments,
  downstreamResponseHeaders,
  upstreamRequestHeaders,
} from "@/lib/api-proxy";

export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 55_000;
const BODYLESS_METHODS = new Set(["GET", "HEAD"]);

interface Context {
  params: Promise<{ path: string[] }>;
}

/**
 * Same-origin proxy to the Northstar API. The UI does not use it yet; it
 * exists so a future httpOnly cookie can live on the web origin. The upstream
 * host is fixed server-side and the client only supplies validated segments.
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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  const hasBody = !BODYLESS_METHODS.has(request.method);
  try {
    const upstream = await fetch(buildUpstreamUrl(base, path, request.nextUrl.search), {
      method: request.method,
      headers: upstreamRequestHeaders(request.headers, process.env.PROXY_SHARED_SECRET),
      body: hasBody ? request.body : undefined,
      redirect: "manual",
      signal: controller.signal,
      ...(hasBody ? { duplex: "half" } : {}),
    } as RequestInit);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: downstreamResponseHeaders(upstream.headers),
    });
  } catch {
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
