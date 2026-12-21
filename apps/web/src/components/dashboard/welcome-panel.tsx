"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import type { Permission } from "@/lib/access";
import { IconX } from "@/components/ui/icons";

const KEY = "northstar-welcome-dismissed";

const SUGGESTIONS: { href: string; label: string; detail: string; permission?: Permission }[] = [
  { href: "/inventory", label: "See stock by branch", detail: "On-hand, reserved and available per warehouse.", permission: "inventory.read" },
  { href: "/purchase-orders", label: "Follow a purchase order", detail: "Open one and track it through to its goods receipt.", permission: "purchase_order.read" },
  { href: "/invoices", label: "Open an invoice", detail: "Check the amounts and the payments recorded against it.", permission: "invoice.read" },
  { href: "/branches", label: "Switch branch", detail: "Use the branch selector at the top of the sidebar to filter by location." },
  { href: "/reports/sales", label: "Browse the sales report", detail: "Company-wide figures for the selected period.", permission: "report.read" },
];

/**
 * First-visit hints on the dashboard. Dismissal is remembered in
 * localStorage (guarded, since storage can be unavailable).
 */
export function WelcomePanel() {
  const { can, apiUser } = useSession();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(KEY) !== "1");
    } catch {
      setVisible(true);
    }
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      /* storage unavailable: it just shows again next time */
    }
  };

  if (!visible) return null;
  const items = SUGGESTIONS.filter((entry) => !entry.permission || can(entry.permission));
  const readOnly = apiUser ? !can("purchase_order.create") : false;

  return (
    <section aria-label="Welcome" className="card relative p-5">
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss welcome panel"
        className="absolute right-3 top-3 grid size-7 place-items-center rounded-full text-ink-4 transition-colors hover:bg-line-soft hover:text-ink"
      >
        <IconX className="size-3.5" />
      </button>
      <h2 className="pr-8 text-[16px] font-extrabold tracking-tight">Welcome to Northstar</h2>
      <p className="mt-1 text-[12.5px] font-medium text-ink-3">
        {readOnly
          ? "This account is read-only: you can explore every permitted screen but nothing can be changed."
          : "A few things worth trying first:"}
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {items.map((entry) => (
          <li key={entry.href}>
            <Link
              href={entry.href}
              className="flex h-full flex-col rounded-xl border border-line px-3 py-2.5 transition-colors hover:bg-line-soft"
            >
              <span className="text-[12.5px] font-bold">{entry.label}</span>
              <span className="mt-0.5 text-[11.5px] font-medium leading-snug text-ink-3">{entry.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
