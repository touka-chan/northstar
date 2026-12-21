# Northstar ERP — Web Console

Next.js (App Router) + TypeScript + Tailwind CSS v4 implementation of the
**"Soft Operations / Light"** design system (`design/design-system.md` v2.0),
adopted from the client's light-mode SaaS reference.

## Run it

```bash
cd apps/web
npm install
npm run dev        # http://localhost:3000
npm run build      # production build + typecheck
npm run typecheck
npm run lint       # ESLint (Next.js recommended + TypeScript; warnings do not fail)
```

## What is implemented

- **App shell** — left sidebar navigation: brand, global search (⌘K / `/`),
  branch/warehouse switcher (working dropdown), primary links, collapsible
  module groups (Procurement, Sales, Finance, Master Data), Settings, Log
  Out and an account menu. Mobile drawer with Esc / click-outside close.
- **Overview dashboard** — KPI cards with flat area sparklines, Month-to-Date
  area/line chart with dashed daily-target line and hover/focus tooltips,
  Top Products, Recent Purchase Orders table (sorting + search), Pending
  Approvals (demo state), working date-range chip.
- **Module screens** — every navigation item resolves to a real screen:
  - list pages with search, sort, column filters and pagination
    (products, categories, units, suppliers, customers, employees, branches,
    warehouses, inventory, stock counts, transfers, purchase orders, goods
    receipts, quotations, sales orders, invoices, payments, expenses);
  - record detail (`/<module>/<id>`) and edit (`/<module>/<id>/edit`);
  - create forms (`/<module>/new`) with inline validation;
  - an approval queue with confirm dialogs;
  - settings with tabs;
  - reports with summary figures and CSV export;
  - audit log (read-only) and a signed-out page.
- **App-level states** — `loading.tsx` skeletons, `error.tsx`, `not-found.tsx`.
- **Auth screens** — `/login` and `/forgot-password`, branded with the logo.
  When the API (`apps/api`) is running, sign-in is real (JWT session, role,
  permissions and branch scope come from the API); when it is unreachable,
  the console falls back to the local demo role model.

All data is sample company data. Approvals, forms and settings are in-memory
only until every module is wired to the NestJS API.

## Connect to the API

```bash
# apps/api must be running on http://localhost:3001
copy .env.example .env.local   # optional; the default URL is localhost:3001/api
```

Sign in with a seeded account, e.g. `paolo.lim@northstar.ph` /
`Northstar123!`. See `apps/api/README.md` for the full list.

## Structure

```
src/
  app/                 layout, globals.css (design tokens), dashboard, catch-all router
  components/
    layout/            app-shell, sidebar, nav-data
    dashboard/         kpi-card, sparkline, sales-mtd-chart, top-products,
                       recent-pos, pending-approvals, date-range-chip
    module/            module-page, data-table, record-detail, record-form,
                       approval-queue, settings-page, report-page, icon-map
    ui/                button, field, dialog, confirm-dialog, menu, tabs,
                       pagination, skeleton, empty-state, status-badge,
                       status-pill, toast, icons
  lib/                 modules.ts (registry + demo records), data.ts, format.ts, utils.ts
```

Every `/…` route is handled by `app/[...slug]/page.tsx`, which resolves the
slug through the registry in `lib/modules.ts`. Adding a module means adding
an entry there (and a nav item in `components/layout/nav-data.ts`).

## Conventions

- Colors, radius and font are Tailwind v4 `@theme` tokens in `globals.css` —
  never hardcode hex in components except chart series (documented).
- Buttons/links use `--color-primary` (#C2410C, WCAG AA on white). Vivid
  orange (#F97316) is graphics-only (logo tile).
- All demo data is synthetic (SRS rule); money renders via `Intl` (`en-PH`,
  PHP), timestamps Asia/Manila.
- Accessibility: skip link, `aria-current` nav, `aria-sort` table headers,
  focus-trapped dialogs, live regions for approvals and toasts, visible focus
  rings, 40px+ touch targets, `prefers-reduced-motion` honored.
