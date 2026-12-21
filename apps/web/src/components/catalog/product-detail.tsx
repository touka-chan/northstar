"use client";

import Link from "next/link";
import { MODULE_BY_PATH } from "@/lib/modules";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordMissing } from "@/components/module/record-missing";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/session-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { formatPHP } from "@/lib/format";
import { catalogApi } from "@/lib/catalog-api";
import { useCatalog, type Catalog } from "./use-catalog";

const PRODUCTS_MODULE = MODULE_BY_PATH.get("products")!;

export function ProductDetailRoute({ id }: { id: string }) {
  const catalog = useCatalog();
  if (!catalog.apiMode) {
    const found = PRODUCTS_MODULE.rows.find((entry) => entry.id === id) ?? PRODUCTS_MODULE.rows[0];
    if (!found) return <RecordMissing backHref="/products" backLabel="Back to Products" />;
    return <RecordDetail module={PRODUCTS_MODULE} row={found} />;
  }
  return <ApiProductDetail id={id} catalog={catalog} />;
}

function ApiProductDetail({ id, catalog }: { id: string; catalog: Catalog }) {
  const { can } = useSession();
  const { toast } = useToast();
  const product = catalog.products.find((entry) => entry.id === id);

  if (catalog.loading && !product) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }
  if (!product) return <RecordMissing backHref="/products" backLabel="Back to Products" />;

  async function archive() {
    if (!catalog.token || !product) return;
    try {
      await catalogApi.updateProduct(catalog.token, product.id, { status: "Inactive" });
      catalog.reload();
      toast({ title: `${product.sku} archived`, description: "Status set to Inactive." });
    } catch (cause) {
      toast({
        title: "Could not archive",
        description: cause instanceof Error ? cause.message : "Unknown error",
        tone: "error",
      });
    }
  }

  const fields: [string, string][] = [
    ["SKU", product.sku],
    ["Category", product.category?.name ?? "Uncategorized"],
    ["Unit of measure", product.uom ? `${product.uom.code} · ${product.uom.name}` : "Not set"],
    ["Selling price", formatPHP(product.sellingPrice)],
    ["Purchase cost", product.purchaseCost === null ? "Not set" : formatPHP(product.purchaseCost)],
    ["Reorder level", String(product.reorderLevel)],
    ["Description", product.description ?? "No description"],
    ["Last updated", new Date(product.updatedAt).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })],
  ];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/products" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Products
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{product.name}</h1>
            <StatusBadge status={product.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {product.sku} · {product.category?.name ?? "Uncategorized"}
          </p>
        </div>
        {can("product.create") ? (
          <div className="flex flex-wrap items-center gap-2">
            {product.status === "Active" ? (
              <Button variant="secondary" className="text-danger" onClick={archive}>
                Archive
              </Button>
            ) : null}
            <Link href={`/products/${product.id}/edit`} className="btn-primary">
              Edit product
            </Link>
          </div>
        ) : null}
      </header>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2" aria-label="Product details">
          <h2 className="text-[16px] font-extrabold tracking-tight">Details</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            {fields.map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-3 border-b border-line-soft py-2.5">
                <dt className="text-[12px] font-semibold text-ink-3">{label}</dt>
                <dd className="max-w-[62%] text-right text-[12.5px] font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="card h-fit p-5" aria-label="Pricing">
          <h2 className="text-[16px] font-extrabold tracking-tight">Pricing</h2>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-4">Selling price</p>
          <p className="text-[28px] font-extrabold leading-none tracking-tight">{formatPHP(product.sellingPrice)}</p>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.06em] text-ink-4">Purchase cost</p>
          <p className="text-[16px] font-extrabold">
            {product.purchaseCost === null ? "Not set" : formatPHP(product.purchaseCost)}
          </p>
          <p className="mt-4 rounded-lg bg-app/70 p-2.5 text-[11px] font-medium leading-relaxed text-ink-3">
            Stock levels live in the inventory module; this record only holds the catalog data.
          </p>
        </section>
      </div>
    </main>
  );
}
