"use client";

import Link from "next/link";
import { IconLock } from "@/components/ui/icons";
import { useSession } from "@/components/session-provider";

/**
 * Clear read-only state for a dedicated write route (new/edit/…) when the
 * signed-in role lacks the permission the API enforces. Rendered instead of
 * the form, so nothing looks editable when it is not.
 */
export function NoPermission({
  permission,
  backHref,
  backLabel,
}: {
  permission: string;
  backHref?: string;
  backLabel?: string;
}) {
  const { persona } = useSession();
  return (
    <main id="main" className="flex min-h-[50dvh] items-center justify-center py-10">
      <div className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-warning-soft text-warning">
          <IconLock className="size-5" />
        </span>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Read-only</p>
        <h1 className="mt-1 text-[20px] font-extrabold tracking-tight">You do not have permission</h1>
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
          The role <b className="text-ink-2">{persona.role}</b> doesn&apos;t include the{" "}
          <code className="rounded bg-app px-1 py-0.5 font-mono text-[11px]">{permission}</code> permission
          for this page. You can still view the records.
        </p>
        {backHref ? (
          <Link href={backHref} className="btn-primary mt-6">
            Back to {backLabel ?? "the list"}
          </Link>
        ) : null}
      </div>
    </main>
  );
}
