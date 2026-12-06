# Northstar ERP — Design System v2.0 ("Soft Operations / Light")

Adopted from the client's reference image (Merivo-style light SaaS dashboard, Piyush on X).
Applies to `apps/web` (Next.js + Tailwind). Constraints that still hold: **no neon, no gradients**,
professional, WCAG AA text contrast. Replaces the v1.0 "Modern Ledger" direction.

---

## 1. Design principles

1. **Light, soft, friendly operations console.** White cards on a cool light-gray app
   background, generous 16px radii, soft hairline borders, no shadows except popovers/modals.
2. **One vibrant primary (orange), quiet everything else.** Orange is reserved for primary
   actions, active accents and chart highlights. Purple/blue are secondary data accents.
   Green/red/amber only for transaction state.
3. **Conventional charts, signature palette.** Per stakeholder direction, the reference's
   dot-matrix visualizations are **not** used for analytics. KPI trends use flat area
   sparklines; period comparisons use bar charts with a dashed target line and banded
   series (above/on-track/below). Chart series colors are fixed tokens (`chart-green/orange/yellow`).
4. **ERP content, reference aesthetics.** Status pills mirror SRS §8.2 state machines,
   branch/warehouse context is always visible, money is PHP, timestamps Asia/Manila,
   all demo data synthetic.
5. **Calm motion.** 150–200ms ease on hover/state, transform/opacity only,
   `prefers-reduced-motion` honored.

---

## 2. Color tokens (light theme)

| Token | Hex | Usage |
|---|---|---|
| `--bg` | `#F5F6F8` | App background |
| `--card` | `#FFFFFF` | Cards, sidebar panels |
| `--sidebar` | `#FBFBFC` | Sidebar background |
| `--line` | `#ECEEF1` | Card borders |
| `--line-soft` | `#F3F4F6` | Row separators, tint fills, active nav bg |
| `--text` | `#17181C` | Primary text |
| `--text-2` | `#4B5563` | Nav/idle text |
| `--text-3` | `#6B7280` | Secondary text (4.8:1 on white ✓) |
| `--text-4` | `#9CA3AF` | Icons, placeholders (decorative only) |
| `--primary` | `#C2410C` | Buttons/links — **AA-safe orange** (5.2:1 w/ white) |
| `--primary-vivid` | `#F97316` | Graphics: dots, icon tints, chart series (≥3:1 pairs only) |
| `--primary-soft` | `#FFEDD5` | Icon tint bg, peach pill bg (#FEF0E5 alt) |
| `--purple / -soft` | `#7C3AED` / `#F1EAFE` | Secondary data accent (KPI 2, thumbs) |
| `--blue / -soft` | `#2563EB` / `#E8F0FE` | Secondary data accent (KPI 3, info state) |
| `--green / -soft` | `#15803D` / `#E8F6EE` | Success: Received, Paid, positive delta |
| `--red / -soft` | `#B91C1C` / `#FDECEC` | Danger: Rejected, Overdue, negative delta |
| `--amber / -soft` | `#A16207` / `#FEF6DE` | Partial, On-hold, below-target |
| `--gray-pill` | `#F3F4F6` / `#4B5563` | Draft, Closed, neutral counts |

Rules: never `#F97316` for body-size text on white (2.8:1) — buttons/links use `#C2410C`;
vivid orange only for graphics paired with a text legend. Dark theme: phase 2, re-verify all pairs.

---

## 3. Typography — single family

**Plus Jakarta Sans** (Google Fonts) — 400 / 500 / 600 / 700 / 800.

| Role | Spec |
|---|---|
| Page title | 26px / 700 / −0.02em |
| Card title | 16px / 700 |
| KPI value | 30–34px / 700 / −0.02em, `font-variant-numeric: tabular-nums` |
| Body / table | 13px / 500 |
| Sub / meta | 11–12px / 500, `--text-3` |
| Pill / badge | 12px / 600 |

Scale: `11 · 12 · 13 · 14.5 · 16 · 26 · 30/34`. Nothing below 11px.

---

## 4. Shape, layout, spacing

- Radii: cards 16px · buttons/inputs 10–12px · pills & dots 999px · icon tiles 10–11px.
- Shadows: none at rest; `0 8px 24px rgba(23,24,28,.10)` for drawers/popovers only.
- App grid: **left sidebar** (240px, sticky; drawer below `lg`) with brand,
  global search, branch/warehouse chip, grouped nav, settings/log-out and the
  account menu. Content: max-width 1400px, centered. (Earlier drafts said
  "top navigation bar"; the implemented design and the HTML mockup use the
  sidebar, which is the adopted direction.)
- Content: max-width 1400px, padding 22–26px, 12-col mental grid, 18px gaps.
- Dashboard rows: 3 KPI cards · [dot chart 2⁄3 + Top Products 1⁄3] · [table 2⁄3 + Approvals 1⁄3].
- Breakpoints: 640 / 900 / 1000 / 1100 / 1440.
- Z-index: 0 content · 20 scrim · 30 sidebar · 40 drawer/modal · 50 toast.

---

## 5. Signature components

- **Sidebar** — logo tile (orange, white 4-point star) + collapse circle button; bordered
  **branch/warehouse switcher** (icon tile + "Manila · MNL-MAIN" + up/down chevrons);
  nav items 38px rounded-10 (active = `--line-soft` pill, no color fill); count badges as
  gray pills; collapsible groups (chevron + plus) for Procurement/Sales/Finance/Master Data;
  bottom: Settings, Log Out, **user card** (bordered, avatar, name, role, up/down chevrons).
- **Page header** — "Welcome back, {user}" + "Last updated {n} sec ago"; right: filter icon
  button, **date-range chip** (calendar + label + chevron), orange primary "+ New Purchase Order".
- **KPI card** — tinted icon tile + title + arrow-up-right link; big number; colored
  ▲/▼ delta + "vs …"; flat area sparkline (single-color 12% fill, no gradient) in the
  card's accent color.
- **Period bar chart** — "Sales — Month to Date": bars banded vs the daily target
  (Above green / On Track orange / Below yellow), dashed target line labeled in-axis,
  "Today · ₱…" pill callout, peach "Target Achieved nn%" pill; remaining days stated
  as text — never faked with placeholder series.
- **Status pill** — soft tinted bg + 6px dot + 12px/600 text; maps exactly to SRS §8.2
  (Submitted=orange, Approved=blue, Partially Received=amber, Received=green, Draft/Closed=gray,
  Rejected/Overdue=red).
- **Data table** — full-bleed inside its card; header row with ⇅ sort affordances
  (`aria-sort` on the active column); supplier/customer cells with initial-avatars;
  destination cells with icon tile + warehouse code; right-aligned tabular amounts;
  horizontal scroll wrapper on narrow screens; search + kebab in the card header.
- **Top Products panel** — tinted product tiles (initials), revenue + units, hairline
  stats row (Revenue / Units / Returns) mirroring the reference's 3-stat footer.
- **Pending approvals** — avatar + doc + amount rows with small Approve (primary) and
  Review (outline) actions; footer "View all n".
- **Brand mark** — 4-point compass star, white on orange tile; wordmark "Northstar".

---

## 6. Accessibility contract (WCAG 2.2 AA)

- All text ≥ 4.5:1 (`--text-3` minimum on white); graphics/edges ≥ 3:1 or text-labeled.
- Primary orange for text/buttons = `#C2410C`; vivid `#F97316` restricted to graphics.
- Focus: 2px `#C2410C` outline, 2px offset, `:focus-visible` only; every icon-only control
  has `aria-label`; decorative SVGs `aria-hidden`.
- Charts: dot charts get `role="img"` + sr-only summaries; legends label every band;
  never color-only meaning (delta = arrow + sign + text).
- Touch targets ≥ 40px (nav 38px+padding, buttons 40px, table rows 44px).
- Drawer: Esc + scrim close, focus returns to hamburger; `aria-expanded` on triggers.
- `prefers-reduced-motion: reduce` kills all transitions.
- Tables: caption, `th scope`, sort chevrons duplicated by `aria-sort`.

---

## 7. Do / Don't

| Do | Don't |
|---|---|
| White cards + hairline borders on `#F5F6F8` | Dark panels, shadows on every card |
| Orange for one primary action per view | Orange body text, orange nav items |
| Dot-matrix charts with gray remainder | Gradients, neon, glow, glass |
| Pills mirror SRS state machines | Inventing statuses per screen |
| "Last updated 30 sec ago" freshness | Undated figures (SRS §11 basis rule) |
| ₱958,450 tabular right-aligned | ₱958.5K in tables, left-aligned money |
