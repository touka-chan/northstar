"use client";

import Link from "next/link";
import { IconArrowLeft, IconBuilding } from "@/components/ui/icons";
import { useScope } from "@/components/scope-provider";

/**
 * Shown when a record belongs to a branch outside the signed-in user's scope.
 * In production the API would refuse the record entirely; this is the UI
 * mirror of that rule (SRS §4.1, BR-015).
 */
export function OutsideScope({
  record,
  branch,
  backHref,
  backLabel,
}: {
  record: string;
  branch: string;
  backHref: string;
  backLabel: string;
}) {
  const { branchName } = useScope();
  return (
    <main id="main" className="flex min-h-[60dvh] items-center justify-center py-16">
      <div className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-warning-soft text-warning">
          <IconBuilding className="size-5" />
        </span>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Outside your scope</p>
        <h1 className="mt-1 text-[20px] font-extrabold tracking-tight">Branch access restricted</h1>
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
          <b className="text-ink-2">{record}</b> belongs to the{" "}
          <b className="text-ink-2">{branch ? branchName(branch) : "another"}</b> branch, which is outside
          your assigned branch scope.
        </p>
        <p className="mt-2 text-[11.5px] font-medium text-ink-4">
          Switch branch from the sidebar, or ask an administrator for access.
        </p>
        <Link href={backHref} className="btn-primary mt-6">
          <IconArrowLeft className="size-4" />
          Back to {backLabel}
        </Link>
      </div>
    </main>
  );
}
