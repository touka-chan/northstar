"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { branchLabel } from "@/lib/scope";
import { SEARCH_ENTRIES } from "@/lib/modules";
import {
  IconArrowUpRight,
  IconBuilding,
  IconCheck,
  IconChevronDown,
  IconChevronsUpDown,
  IconGear,
  IconLogOut,
  IconSearch,
  IconX,
} from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import { NAV_FOOTER, NAV_GROUPS, NAV_MAIN, type NavLeaf } from "./nav-data";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";

interface SidebarProps {
  drawerOpen: boolean;
  onDrawerClose: () => void;
}

export function Sidebar({ drawerOpen, onDrawerClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { can, persona, roleLabel, signOut } = useSession();
  const { branch, setBranch, allowed, branches, canSeeAll } = useScope();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [ctxOpen, setCtxOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeResult, setActiveResult] = useState(0);
  const ctxBtnRef = useRef<HTMLButtonElement>(null);

  const maySee = (leaf: NavLeaf) => !leaf.permission || can(leaf.permission);
  const mainLeaves = NAV_MAIN.filter(maySee);
  const navGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(maySee),
  })).filter((group) => group.items.length > 0);
  const footerLeaves = NAV_FOOTER.filter(maySee);

  // Codes/names come from GET /branches (via ScopeProvider); the demo
  // constants are only the no-API fallback inside branchLabel.
  const visibleBranches = branches.length > 0 ? branches : allowed.map((code) => ({ code, name: branchLabel(code) }));
  const branchOptions =
    canSeeAll || visibleBranches.length > 1
      ? [
          { code: "all", label: "ALL", sub: canSeeAll ? "Company-wide" : "All my branches" },
          ...visibleBranches.map((entry) => ({ code: entry.code, label: entry.code, sub: `${entry.name} branch` })),
        ]
      : [{ code: visibleBranches[0]?.code ?? allowed[0], label: visibleBranches[0]?.code ?? allowed[0], sub: `${visibleBranches[0]?.name ?? branchLabel(visibleBranches[0]?.code ?? "")} branch` }];
  const currentBranch = branchOptions.find((option) => option.code === branch) ?? branchOptions[0];

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing && !searchOpen)) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        if (searchOpen) {
          setSearchOpen(false);
        } else if (ctxOpen) {
          setCtxOpen(false);
          ctxBtnRef.current?.focus();
        } else if (drawerOpen) {
          onDrawerClose();
          document.getElementById("mobile-menu-btn")?.focus();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ctxOpen, drawerOpen, onDrawerClose, searchOpen]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  async function handleLogout() {
    await signOut();
    router.push("/login");
  }

  useEffect(() => {
    if (!drawerOpen) return;
    const active = document.querySelector<HTMLElement>('nav[aria-label="Modules"] a[aria-current="page"]');
    active?.scrollIntoView({ block: "nearest" });
  }, [drawerOpen, pathname]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const pool = needle
      ? SEARCH_ENTRIES.filter((entry) => `${entry.label} ${entry.meta}`.toLowerCase().includes(needle))
      : SEARCH_ENTRIES.filter((entry) => entry.meta === "Module");
    return pool.slice(0, 8);
  }, [query]);

  function go(href: string) {
    setSearchOpen(false);
    setQuery("");
    router.push(href);
  }

  const renderLeaf = (leaf: NavLeaf, sub: boolean) => {
    const Icon = leaf.icon;
    const active = isActive(leaf.href);
    const classes = cn(
      "flex w-full items-center gap-2.5 rounded-[10px] text-ink-2 transition-colors hover:bg-line-soft hover:text-ink",
      sub ? "h-9 pl-4 pr-3 text-[12.5px] font-medium" : "h-10 px-3 text-[13px] font-semibold",
      active && "bg-line-soft text-ink"
    );
    const content = (
      <>
        <Icon className={cn("shrink-0", sub ? "size-4" : "size-[18px]", active ? "text-primary" : "text-ink-4")} />
        <span className="flex-1 truncate text-left">{leaf.label}</span>
        {leaf.badge ? (
          <span className="grid h-5 min-w-5 place-items-center rounded-md bg-line-soft px-1.5 text-[11px] font-bold text-ink-2">
            {leaf.badge}
          </span>
        ) : null}
      </>
    );
    return (
      <li key={leaf.href}>
        {leaf.action === "logout" ? (
          <button type="button" onClick={() => void handleLogout()} className={classes}>
            {content}
          </button>
        ) : (
          <Link
            href={leaf.href}
            aria-current={active ? "page" : undefined}
            onClick={onDrawerClose}
            className={classes}
          >
            {content}
          </Link>
        )}
      </li>
    );
  };

  return (
    <>
      <aside
        aria-label="Main navigation"
        className={cn(
          "sticky top-0 z-30 flex h-dvh w-[240px] flex-col border-r border-line bg-sidebar",
          "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:w-[272px] max-lg:-translate-x-full max-lg:transition-transform max-lg:duration-200",
          drawerOpen && "max-lg:translate-x-0 max-lg:shadow-[0_8px_24px_rgba(23,24,28,0.12)]"
        )}
      >
        {/* Brand */}
        <div className="flex items-center gap-2 px-4 pb-3 pt-5">
          <Link href="/" aria-label="Northstar ERP — Overview" className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="Northstar" className="h-8 w-auto max-w-full" />
          </Link>
          <button
            type="button"
            onClick={onDrawerClose}
            aria-label="Close navigation"
            className="ml-auto grid size-8 shrink-0 place-items-center rounded-full border border-line bg-card text-ink-3 lg:hidden"
          >
            <IconX className="size-4" />
          </button>
        </div>

        {/* Global search trigger */}
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-full items-center gap-2 rounded-[10px] border border-line bg-card px-2.5 text-left text-[12px] font-medium text-ink-4 transition-colors hover:bg-line-soft"
          >
            <IconSearch className="size-3.5 shrink-0" />
            <span className="flex-1">Search…</span>
            <kbd className="rounded border border-line bg-app px-1 py-0.5 text-[10px] font-bold text-ink-3">⌘K</kbd>
          </button>
        </div>

        {/* Branch context (scoped by role assignment) */}
        <div className="px-3 pb-3">
          <div className="relative">
            <button
              ref={ctxBtnRef}
              type="button"
              onClick={() => branchOptions.length > 1 && setCtxOpen((v) => !v)}
              aria-haspopup={branchOptions.length > 1 ? "listbox" : undefined}
              aria-expanded={branchOptions.length > 1 ? ctxOpen : undefined}
              aria-label={`Branch context: ${currentBranch.label}, ${currentBranch.sub}.${branchOptions.length > 1 ? " Change branch" : " Assigned branch"}`}
              className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-card p-2.5 text-left transition-colors hover:bg-line-soft"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-line-soft text-ink-2">
                <IconBuilding className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-bold leading-tight">{currentBranch.label}</span>
                <span className="block truncate text-[10.5px] font-medium leading-tight text-ink-3">{currentBranch.sub}</span>
              </span>
              {branchOptions.length > 1 ? (
                <IconChevronsUpDown className="ml-auto size-3.5 shrink-0 text-ink-4" />
              ) : null}
            </button>
            {ctxOpen && branchOptions.length > 1 && (
              <>
                <div className="fixed inset-0 z-10" aria-hidden="true" onClick={() => setCtxOpen(false)} />
                <ul
                  role="listbox"
                  aria-label="Branch"
                  className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-[0_8px_24px_rgba(23,24,28,0.12)]"
                >
                  {branchOptions.map((option) => (
                    <li key={option.code}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={option.code === branch}
                        onClick={() => {
                          setBranch(option.code);
                          setCtxOpen(false);
                          ctxBtnRef.current?.focus();
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[12.5px] font-semibold transition-colors hover:bg-line-soft"
                      >
                        <span>
                          {option.label}
                          <span className="ml-1.5 font-medium text-ink-3">{option.sub}</span>
                        </span>
                        {option.code === branch && <IconCheck className="size-3.5 shrink-0 text-primary" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>

        {/* Navigation */}
        <p className="px-4 pb-2 text-[10.5px] font-medium leading-snug text-ink-4">
          Filters inventory, purchasing, sales, finance, stock and quotation lists. Not filtered: audit log, employees, reports.
        </p>
        <nav aria-label="Modules" className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4">
          <ul className="flex flex-col gap-1">
            {mainLeaves.map((leaf) => renderLeaf(leaf, false))}

            {navGroups.map((group) => {
              const groupActive = group.items.some((leaf) => isActive(leaf.href));
              const open = openGroups[group.label] ?? groupActive;
              return (
                <li key={group.label} className="mt-2">
                  <button
                    type="button"
                    onClick={() => setOpenGroups((s) => ({ ...s, [group.label]: !open }))}
                    aria-expanded={open}
                    className="flex h-9 w-full items-center gap-2 rounded-[10px] px-3 text-[12.5px] font-semibold text-ink-3 transition-colors hover:bg-line-soft hover:text-ink"
                  >
                    <IconChevronDown
                      className={cn("size-3.5 shrink-0 text-ink-4 transition-transform duration-200", !open && "-rotate-90")}
                    />
                    <span className="flex-1 text-left">{group.label}</span>
                  </button>
                  {open && <ul className="flex flex-col gap-1 pb-1 pt-1">{group.items.map((leaf) => renderLeaf(leaf, true))}</ul>}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Footer: settings, log out, user */}
        <div className="border-t border-line px-3 py-3">
          <ul className="flex flex-col gap-1">{footerLeaves.map((leaf) => renderLeaf(leaf, false))}</ul>
          <Menu
            align="left"
            openUp
            className="mt-3"
            ariaLabel="Account menu"
            menuClassName="w-full"
            trigger={
              <span className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-card p-2.5 text-left transition-colors hover:bg-line-soft">
                <span className="grid size-[34px] shrink-0 place-items-center rounded-full bg-primary-soft text-[12px] font-extrabold text-primary">
                  {persona.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-bold leading-tight">{persona.name}</span>
                  <span className="block truncate text-[10.5px] font-medium leading-tight text-ink-3">{roleLabel}</span>
                </span>
                <IconChevronsUpDown className="ml-auto size-3.5 shrink-0 text-ink-4" />
              </span>
            }
            items={[
              { label: "Settings", href: "/settings", icon: <IconGear className="size-4" /> },
              { label: "Log Out", onSelect: () => void handleLogout(), icon: <IconLogOut className="size-4" />, tone: "danger" },
            ]}
          />
        </div>
      </aside>

      {searchOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
          <div className="fixed inset-0 bg-ink/40" aria-hidden="true" onClick={() => setSearchOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Global search"
            className="relative w-full max-w-lg overflow-hidden rounded-card border border-line bg-card shadow-[0_8px_24px_rgba(23,24,28,0.18)]"
          >
            <div className="flex items-center gap-2 border-b border-line-soft px-4">
              <IconSearch className="size-4 shrink-0 text-ink-4" />
              <input
                autoFocus
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveResult(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveResult((index) => Math.min(index + 1, results.length - 1));
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveResult((index) => Math.max(index - 1, 0));
                  } else if (event.key === "Enter" && results[activeResult]) {
                    event.preventDefault();
                    go(results[activeResult].href);
                  }
                }}
                placeholder="Search modules, products, orders, suppliers…"
                aria-label="Search"
                className="h-12 flex-1 bg-transparent text-[13.5px] font-semibold placeholder:font-medium placeholder:text-ink-4"
              />
              <kbd className="rounded border border-line bg-app px-1.5 py-0.5 text-[10px] font-bold text-ink-3">ESC</kbd>
            </div>
            <ul className="max-h-80 overflow-y-auto py-1.5">
              {results.length === 0 ? (
                <li className="px-4 py-8 text-center text-[12.5px] font-medium text-ink-3">
                  No matches for &ldquo;{query}&rdquo;.
                </li>
              ) : (
                results.map((entry, index) => (
                  <li key={`${entry.href}-${entry.label}`}>
                    <button
                      type="button"
                      onClick={() => go(entry.href)}
                      onMouseEnter={() => setActiveResult(index)}
                      className={cn(
                        "flex w-full items-center gap-2.5 px-4 py-2 text-left transition-colors",
                        index === activeResult ? "bg-line-soft" : "hover:bg-line-soft"
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-bold">{entry.label}</span>
                        <span className="block text-[10.5px] font-medium text-ink-3">{entry.meta}</span>
                      </span>
                      <IconArrowUpRight className="size-3.5 shrink-0 text-ink-4" />
                    </button>
                  </li>
                ))
              )}
            </ul>
            <div className="flex items-center gap-3 border-t border-line-soft px-4 py-2 text-[10.5px] font-medium text-ink-4">
              <span>↑↓ navigate</span>
              <span>↵ open</span>
              <span>esc close</span>
            </div>
          </div>
        </div>
      ) : null}

      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={onDrawerClose}
          className="fixed inset-0 z-20 bg-ink/40 lg:hidden"
        />
      )}
    </>
  );
}
