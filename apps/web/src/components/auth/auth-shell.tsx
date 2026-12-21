import type { ReactNode } from "react";
import { IconBox, IconShieldCheck, IconTruck } from "@/components/ui/icons";

const POINTS = [
  {
    icon: IconBox,
    title: "Inventory you can trust",
    text: "Branch and warehouse stock that reconciles to every movement.",
  },
  {
    icon: IconTruck,
    title: "Purchasing without surprises",
    text: "Purchase orders, approvals and receiving in one traceable flow.",
  },
  {
    icon: IconShieldCheck,
    title: "Auditable by default",
    text: "Every posted transaction keeps its source, actor and timestamp.",
  },
];

/**
 * Split authentication layout: brand panel on the left (lg and up), form on
 * the right. The console shell is skipped for these routes in AppShell.
 */
export function AuthShell({ children, footer }: { children: ReactNode; footer?: string }) {
  return (
    <div className="flex min-h-dvh bg-card">
      <aside className="relative hidden overflow-hidden bg-peach p-10 lg:flex lg:w-[45%] lg:flex-col lg:justify-between xl:p-14">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="pointer-events-none absolute -right-20 -top-16 size-80 text-primary/10 xl:size-96"
        >
          <path fill="currentColor" d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="pointer-events-none absolute -bottom-24 -left-16 size-72 text-primary/5"
        >
          <path fill="currentColor" d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" />
        </svg>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Northstar" className="relative h-11 w-auto" />

        <div className="relative py-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            Northstar Trading Corporation
          </p>
          <p className="mt-3 max-w-md text-[36px] font-extrabold leading-[1.06] tracking-tight text-ink xl:text-[40px]">
            One source of truth for stock, purchasing and sales.
          </p>
          <ul className="mt-8 flex max-w-md flex-col gap-4">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-card text-primary">
                  <Icon className="size-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-extrabold leading-snug">{title}</span>
                  <span className="mt-0.5 block text-[12px] font-medium leading-relaxed text-ink-3">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[11px] font-medium text-ink-3">
          Northstar Trading Corporation · PHP · Asia/Manila
        </p>
      </aside>

      <main id="main" className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Northstar" className="mb-8 h-9 w-auto lg:hidden" />
          {children}
          {footer ? (
            <p className="mt-10 text-center text-[11px] font-medium text-ink-4">{footer}</p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
