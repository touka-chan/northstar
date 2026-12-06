"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ThemeToggle } from "@/components/theme-toggle";
import { Menu } from "@/components/ui/menu";
import { IconBell, IconChevronRight, IconMenu } from "@/components/ui/icons";

interface Crumb {
  label: string;
  href?: string;
}

function crumbsFor(pathname: string): Crumb[] {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return [{ label: "Overview" }];

  const base = `/${segments[0]}`;
  const title = MODULE_BY_PATH.get(segments[0])?.title ?? segments[0].replace(/-/g, " ");
  if (segments.length === 1) return [{ label: title }];

  const rest = segments
    .slice(1)
    .map((segment) =>
      segment === "new" ? "New" : segment === "edit" ? "Edit" : decodeURIComponent(segment)
    )
    .join(" / ");
  return [
    { label: title, href: base },
    { label: rest },
  ];
}

const NOTIFICATIONS = [
  { id: "n1", label: "PO-2026-0155 is overdue", href: "/purchase-orders/PO-2026-0155" },
  { id: "n2", label: "Stock is below reorder level in 2 warehouses", href: "/inventory" },
  { id: "n3", label: "3 approvals are waiting for a decision", href: "/approvals" },
];

export function Header({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname();
  const [readIds, setReadIds] = useState<string[]>([]);
  const crumbs = crumbsFor(pathname);
  const unread = NOTIFICATIONS.filter((entry) => !readIds.includes(entry.id)).length;

  const markRead = (id: string) =>
    setReadIds((current) => (current.includes(id) ? current : [...current, id]));

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-card/95 px-3 backdrop-blur sm:px-5 lg:px-8">
      <button
        id="mobile-menu-btn"
        type="button"
        onClick={onMenu}
        aria-label="Open navigation"
        className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-card text-ink-2 transition-colors hover:bg-line-soft lg:hidden"
      >
        <IconMenu className="size-4" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="Northstar" className="h-6 w-auto lg:hidden" />

      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-[12px] font-semibold text-ink-3 sm:flex">
        <Link href="/" className="shrink-0 transition-colors hover:text-ink">
          Home
        </Link>
        {crumbs.map((crumb) => (
          <span key={crumb.label} className="flex min-w-0 items-center gap-1">
            <IconChevronRight className="size-3 shrink-0 text-ink-4" />
            {crumb.href ? (
              <Link href={crumb.href} className="truncate transition-colors hover:text-ink">
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate text-ink">{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>

      <div className="ml-auto flex items-center gap-1.5">
        <Menu
          ariaLabel={`Notifications (${unread} unread)`}
          align="right"
          trigger={
            <span className="relative grid size-9 place-items-center rounded-lg border border-line bg-card text-ink-2 transition-colors hover:bg-line-soft">
              <IconBell className="size-4" />
              {unread > 0 ? (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9.5px] font-extrabold text-on-primary">
                  {unread}
                </span>
              ) : null}
            </span>
          }
          items={[
            ...NOTIFICATIONS.map((entry) => ({
              label: entry.label,
              href: entry.href,
              onSelect: () => markRead(entry.id),
              icon: readIds.includes(entry.id) ? (
                <span className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              ),
            })),
            {
              label: unread > 0 ? "Mark all as read" : "All caught up",
              disabled: unread === 0,
              onSelect: () => setReadIds(NOTIFICATIONS.map((entry) => entry.id)),
            },
          ]}
        />

        <ThemeToggle />
      </div>
    </header>
  );
}
