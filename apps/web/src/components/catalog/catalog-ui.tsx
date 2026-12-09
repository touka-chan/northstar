"use client";

import { MODULE_BY_PATH } from "@/lib/modules";
import { ModulePage } from "@/components/module/module-page";
import { useCatalog, type Catalog } from "./use-catalog";
import { Button } from "@/components/ui/button";
import { SkeletonTable } from "@/components/ui/skeleton";

export function CatalogError({ message, onRetry }: { message: string; onRetry: () => void }) {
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

/** Shared loading / error states for the API-backed catalog pages. */
export function CatalogState({ catalog }: { catalog: Catalog }) {
  if (catalog.loading) return <SkeletonTable />;
  if (catalog.error) return <CatalogError message={catalog.error} onRetry={catalog.reload} />;
  return null;
}

export const CATEGORIES_MODULE = MODULE_BY_PATH.get("categories")!;
export const UNITS_MODULE = MODULE_BY_PATH.get("units")!;

export type { Catalog } from "./use-catalog";
export { ModulePage, useCatalog };
