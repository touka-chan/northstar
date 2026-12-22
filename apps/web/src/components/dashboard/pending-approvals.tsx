"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { approvalsSeed } from "@/lib/data";
import { AVATAR_TONE } from "@/components/ui/status-pill";
import { IconChevronRight } from "@/components/ui/icons";
import { useSession } from "@/components/session-provider";

type UiState = "pending" | "approved";

/**
 * Approvals act on local UI state only — nothing is persisted until the
 * NestJS API is connected (see README). The live region announces decisions
 * to screen readers.
 */
export function PendingApprovals({ className }: { className?: string }) {
  const { can } = useSession();
  const mayDecide = can("approval.decide");
  const mayOpen = can("approval.read");
  const [items, setItems] = useState(approvalsSeed.map((a) => ({ ...a, ui: "pending" as UiState })));
  const [openId, setOpenId] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  const pendingCount = items.filter((i) => i.ui === "pending").length;

  function approve(id: string, doc: string) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ui: "approved" } : i)));
    setAnnounce(`${doc} approved. ${pendingCount - 1} approvals remaining.`);
  }

  // Without approval.read the sample figures would look live but mean nothing.
  if (!mayOpen) return null;

  return (
    <article className={cn("card p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-extrabold tracking-tight">
          Pending Approvals{" "}
          <span className="ml-1 inline-grid h-5 min-w-5 place-items-center rounded-md bg-line-soft px-1.5 align-middle text-[11px] font-bold text-ink-2">
            {pendingCount}
          </span>
          <span className="ml-1.5 rounded-full bg-app px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-ink-4">
            Sample data
          </span>
        </h2>
      </div>

      <ul className="mt-2">
        {items.map((item) => {
          const expanded = openId === item.id;
          return (
            <li key={item.id} className="border-b border-line-soft py-3 first:pt-1 last:border-b-0">
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 grid size-[30px] shrink-0 place-items-center rounded-full text-[10.5px] font-extrabold",
                    AVATAR_TONE[item.tone]
                  )}
                >
                  {item.initials}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-extrabold leading-snug">{item.doc}</p>
                  <p className="mt-0.5 truncate text-[11.5px] font-medium leading-snug text-ink-3">{item.desc}</p>
                  {item.ui === "pending" ? (
                    mayDecide ? (
                      <div className="mt-2 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => approve(item.id, item.doc)}
                          title="Demo only — no data is persisted yet"
                          className="inline-flex h-7 items-center rounded-lg bg-primary px-2.5 text-xs font-bold text-on-primary transition-colors hover:bg-primary-strong"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpenId(expanded ? null : item.id)}
                          aria-expanded={expanded}
                          className="inline-flex h-7 items-center rounded-lg border border-line bg-card px-2.5 text-xs font-bold text-ink-2 transition-colors hover:bg-line-soft"
                        >
                          Review
                        </button>
                      </div>
                    ) : null
                  ) : (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
                      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                      Approved
                    </p>
                  )}
                  {expanded && (
                    <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-app/70 p-2.5 text-[11.5px]">
                      <dt className="font-semibold text-ink-3">Requested by</dt>
                      <dd className="font-semibold">{item.requestedBy}</dd>
                      <dt className="font-semibold text-ink-3">Date</dt>
                      <dd className="font-semibold">{item.date}</dd>
                      <dt className="font-semibold text-ink-3">Destination</dt>
                      <dd className="font-semibold">{item.destination}</dd>
                    </dl>
                  )}
                </div>
                <span className="shrink-0 text-[12.5px] font-extrabold">{item.amountLabel}</span>
              </div>
            </li>
          );
        })}
      </ul>

      {mayOpen ? (
        <Link
          href="/approvals"
          className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-bold text-primary hover:underline"
        >
          View all approvals
          <IconChevronRight className="size-3" />
        </Link>
      ) : null}
      <div aria-live="polite" className="sr-only">
        {announce}
      </div>
    </article>
  );
}
