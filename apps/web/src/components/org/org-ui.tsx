"use client";

import { MODULE_BY_PATH } from "@/lib/modules";
import { ModulePage } from "@/components/module/module-page";
import { Button } from "@/components/ui/button";
import { SkeletonTable } from "@/components/ui/skeleton";
import type { Org } from "./use-org";

export function OrgError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="card p-8 text-center">
      <p className="text-[13px] font-semibold text-danger">{message}</p>
      <Button variant="secondary" className="mt-3" onClick={onRetry}>
        Try again
      </Button>
    </section>
  );
}

export function LiveApiBadge() {
  return (
    <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
      Live API
    </span>
  );
}

/** Shared loading / error states for the API-backed organization pages. */
export function OrgState({ org }: { org: Org }) {
  if (org.loading) return <SkeletonTable />;
  if (org.error) return <OrgError message={org.error} onRetry={org.reload} />;
  return null;
}

/** Inline banner for API action failures (409s, blocked deactivations, …). */
export function OrgActionError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
      {message}
    </p>
  );
}

export const BRANCHES_MODULE = MODULE_BY_PATH.get("branches")!;
export const WAREHOUSES_MODULE = MODULE_BY_PATH.get("warehouses")!;

export { ModulePage };
