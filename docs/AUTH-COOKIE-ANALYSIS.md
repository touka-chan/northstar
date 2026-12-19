# Moving the web login token from localStorage to an httpOnly cookie

Read-only analysis. No code was changed. Line references are to the current `master`.

## 1. Current flow

### Web (`apps/web`)
- **API base URL**: `src/lib/api.ts:9` - `NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api"`, baked in at build time.
- **Storage**: `src/lib/api.ts:10` `TOKEN_KEY = "northstar-token"`; `readToken`/`writeToken` (`:75-90`) use `window.localStorage`.
- **Attaching**: `apiFetch` (`:45-73`) sends `authorization: Bearer <options.token>` (`:53`). The token is a per-call argument; no `credentials` option is set (browser default `same-origin`), `cache: "no-store"` (`:56`).
- **Session state**: `src/components/session-provider.tsx:57` keeps the token in React state. On mount it reads localStorage (`:62`, `:73`) and calls `/auth/me` (`:80`); a 401 clears the token (`:89-91`). `signIn` (`:110-130`) stores `result.accessToken` (`:116-117`). `signOut` (`:132-150`) posts `/auth/logout` best-effort (`:136`) then clears storage (`:141-144`). The login form calls `signIn` (`src/components/auth/login-form.tsx:18,35`).
- **Propagation**: 54 web files and 319 occurrences reference `token`; the 12 `src/lib/*-api.ts` clients all take a token parameter. Any design that removes the token from the client touches all of them unless the function signatures are kept.
- **Middleware**: `src/middleware.ts:7-12` only redirects `/log-out` to `/login`. There is no server-side auth in the web app.
- **Session list**: none exists - no endpoint and no UI. Only revocable `Session` rows in the database.

### API (`apps/api`)
- **Guard**: `src/common/guards/jwt-auth.guard.ts` reads **only** `Authorization: Bearer` (`:35-38`), verifies the JWT (`:42`), loads the `Session` row by `sid` (`:47-57`), rejects revoked/expired sessions (`:59-61`) and inactive users (`:62-64`), then loads roles, permissions and branches fresh from the database (`:66-78`).
- **Issuance**: `src/auth/auth.service.ts:89-98` - `Session` row with `expiresAt` derived from `JWT_EXPIRES_IN` (default `8h`, `:13-18`, `:89`), plus `ip`/`userAgent` (`:91`), then JWT `{ sub, sid }` (`:98`).
- **Revocation**: logout sets `revokedAt` (`:171-178`); password reset revokes all sessions (`:255-260`).
- **CORS**: `src/main.ts:11-14` - `origin` is `CORS_ORIGIN` split on `","` (unset defaults to `http://localhost:3000`), `credentials: true`.
- **Throttler**: global 120/min (`src/app.module.ts:30`); login 5/min (`LOGIN_THROTTLE_LIMIT`), forgot-password 3, reset-password 5 (`src/auth/auth.controller.ts:17,37,44`). The default tracker is `req.ip`. **`trust proxy` is not configured** (`main.ts` has no such setting), so behind Render's proxy `req.ip` is the proxy address for every user: the per-IP throttle cannot distinguish clients in production, and `Session.ip` (`auth.controller.ts:21`) records the proxy. This is already an issue today.

## 2. Candidate designs

A cookie is scoped to a host. `SameSite` compares *sites* (registrable domain). `northstar.lancebradly00.workers.dev` and `northstar-srbx.onrender.com` are different sites, so a cookie set by the API is a **third-party cookie** for the web page. Third-party cookies need `SameSite=None; Secure`, and are blocked or partitioned by browsers (Safari blocks them; Firefox partitions them; Chrome no longer blocks by default but behavior varies). Sources: [MDN third-party cookies](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies), [web.dev SameSite recipes](https://web.dev/articles/samesite-cookie-recipes), [Chromium SameSite FAQ](https://chromium.org/updates/same-site/faq).

| Dimension | (A) Same-origin proxy on the Worker | (B) Shared parent domain + API-set cookie | (C) Hardened bearer token |
|---|---|---|---|
| Works today on workers.dev + onrender.com | **Yes** - the browser only talks to the web origin | No - needs a registered domain | Yes |
| Web changes | Proxy route/rewrite, login/logout handling, session provider, 12 libs or keep token param | `NEXT_PUBLIC_API_URL` -> `https://api.example.com` | Short token lifetime, refresh, CSP |
| API changes | Optional: cookie parsing + Origin check; or none if the proxy injects the header (recommended) | Set-Cookie on login, clear on logout, Origin check, `trust proxy` | Refresh/rotation endpoints, `trust proxy` |
| CI / tests | API e2e unchanged while bearer stays | API e2e unchanged while bearer stays; web env var | New tests for refresh/expiry |
| Latency / cold starts | +1 Worker hop; Render cold start unchanged (free tier sleeps; tens of seconds on wake) | No extra hop; Render cold start unchanged | None |
| Cloudflare Workers free limits | One invocation + 1 external subrequest per API call; Free plan: 100,000 req/day, 10 ms CPU, 50 subrequests, 128 MB ([limits](https://developers.cloudflare.com/workers/platform/limits/)) | Only static assets hit the Worker - no impact on API traffic | None |
| Client IP for throttle/lockout | Worker must forward `CF-Connecting-IP` as `X-Forwarded-For`; API needs `trust proxy` = 1 hop, else everyone shares Render's IP | Same `trust proxy` issue (Render's edge) | Same `trust proxy` issue |
| CSRF | Cookie on the web origin: `SameSite=Lax` blocks cross-site POSTs; add Origin/Referer check on unsafe methods | Same: `SameSite=Lax` + Origin check | Not applicable (header, not ambient) |
| Cookie attributes | `__Host-northstar_session; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=<JWT expiry>`, no `Domain` | `northstar_session; HttpOnly; Secure; SameSite=Lax`, `Domain=example.com` optional | n/a |
| Logout / revocation | Proxied `/auth/logout` revokes the Session; clear the cookie too | Same | Same |
| Local dev (3010/3011) | Next dev proxies to `localhost:3011`; cookie on `localhost`, no `Secure` in dev | `localhost` cookies work across ports (same site) | Unchanged |
| Keep bearer for e2e/scripts | **Yes** - guard keeps header support | **Yes** | Yes |

Notes per design:
- **(A)** Two variants: the proxy injects `Authorization` from the httpOnly cookie (API guard untouched), or the API itself reads the cookie (more API surface, but works without a proxy for other clients). The first is the smallest change. The Worker sets the cookie on login and clears it on logout; the API's `Set-Cookie` (if any) must not leak through with a `Domain`.
- **(B)** Requires buying a domain (a few dollars a year); Cloudflare's free plan supports custom domains on the web Worker and Render's free plan supports custom domains (to be confirmed in their dashboards). Same-site means no third-party cookie problem even though the origins differ; CORS must still allow the exact web origin with credentials (already the case). It is the cleanest end state but has a purchase prerequisite.
- **(C)** Reduces the blast radius of a stolen token but does not remove it: XSS can still read localStorage. A strict CSP for this Next app is non-trivial because of the inline theme script (`src/app/layout.tsx:29`).

## 3. Risks and unknowns (not verifiable from the repo)

- Whether this OpenNext Cloudflare adapter version proxies Next rewrites/route handlers and streams responses correctly - needs a spike; I did not run anything.
- Whether a Worker proxy stays within the Free plan's 10 ms CPU for large API responses - unmeasured. Request count (100k/day) and subrequests (50/request) are the documented limits.
- Render free-tier cold start duration - not measured here; earlier live checks answered in ~2 s when the service was warm.
- Exact browser third-party cookie behavior in 2026 - documented above, but it changes; must be re-checked at implementation time.
- How many proxy hops exist between Render's edge and the app, and whether `X-Forwarded-For` arrives as expected - needs a live header check (no deploy allowed here).
- Whether Cloudflare/Render free plans allow the custom domains for design (B) - check in their dashboards.
- CSP feasibility with the inline theme script.
- No "session list" exists today; if it is expected, it needs a new endpoint (out of scope).

## 4. Recommendation

**Design (A), same-origin proxy on the web Worker, with the API keeping bearer support.**

Reasons:
1. It works today with the existing free hosting; no purchase.
2. The cookie becomes first-party on the web origin, which is the only reliable option across workers.dev and onrender.com.
3. The API guard and the whole e2e suite stay unchanged if the proxy injects the header; the change is concentrated in the web app.
4. It can ship in reversible steps alongside the existing localStorage path.

What would change my mind: buying a domain (then (B) is simpler - no extra hop or subrequest), or a spike showing the Worker cannot proxy this API reliably (then (B) or (C)).

## 5. Implementation plan (small sessions)

**Session 1 - API: real client IP behind the proxy**
- Goal: configure `trust proxy` (one hop) so the throttler, lockout and `Session.ip` see the client, and forward `X-Forwarded-For` from the web Worker later.
- Files: `apps/api/src/main.ts`, maybe a small e2e assertion.
- Tests: existing suite; optionally assert the throttle key differs by forwarded IP in a test.
- Migration: none. Manual: none. Rollback: revert the commit; throttling returns to the shared-IP behavior.

**Session 2 - API: accept the session cookie in addition to the bearer header (dual mode)**
- Goal: `JwtAuthGuard` reads `Authorization` first, then the `northstar_session` cookie; for cookie-authenticated unsafe methods check `Origin` against `CORS_ORIGIN`. Bearer stays authoritative for e2e and scripts.
- Files: `jwt-auth.guard.ts`, a small cookie helper, `main.ts` (Origin check), new e2e cases (cookie login works, bearer works, wrong Origin is rejected).
- Migration: none (same JWT, same `Session` rows). Manual: none. Rollback: revert; the guard ignores cookies again.

**Session 3 - Web: proxy route and cookie issuance (feature-flagged)**
- Goal: add `/api/*` proxy on the web origin (route handler that forwards to `NEXT_PUBLIC_API_URL`, forwards `X-Forwarded-For` from `CF-Connecting-IP`, injects `Authorization` from the cookie) and set the httpOnly cookie after a successful login. Keep writing localStorage for one release.
- Files: new `apps/web/src/app/api/[...path]/route.ts` (or Next rewrites), `src/lib/api.ts`, `session-provider.tsx`, login/logout components.
- Tests: web has no test suite; verify manually in dev (3010 -> 3011) plus the API e2e suite unchanged.
- Migration: none. Manual: redeploy web after the API. Rollback: the flag off - the client keeps using the bearer token.

**Session 4 - Web: read from the cookie and stop writing localStorage**
- Goal: on startup call `/auth/me` with the cookie; keep a one-release fallback: if localStorage still has a token, use the bearer path until the next successful login. Clear localStorage after the cookie is set.
- Files: `session-provider.tsx`, `src/lib/api.ts`, the 12 libs only if signatures change (they do not need to).
- Tests: manual dev login/logout, refresh, expiry; API e2e unchanged.
- Migration: none. Manual: redeploy web. Rollback: redeploy the previous web release - old tokens are still in localStorage for users who have not logged in since.

**Session 5 - Web: remove the localStorage path, optional CSP**
- Goal: delete `readToken`/`writeToken` and the token plumbing; tighten CSP if feasible.
- Files: `src/lib/api.ts`, all token call sites (largest diff), `layout.tsx` if CSP.
- Tests: full manual pass; API e2e unchanged.
- Migration: none. Manual: redeploy. Rollback: revert and redeploy.

**Transition plan**: sessions 3-4 keep both paths for one release. A user with an existing localStorage token keeps working through the bearer fallback; after their next login the cookie is set and localStorage cleared. A user whose cookie is missing or expired falls back to the stored bearer token until it is cleared. Nothing is deleted until session 5.

No database migration is needed for any design: the cookie carries the same JWT and the `Session` table is unchanged.
