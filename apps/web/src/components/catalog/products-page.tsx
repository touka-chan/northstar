"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSession } from "@/components/session-provider";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ModulePage } from "@/components/module/module-page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { IconPlus, IconSearch } from "@/components/ui/icons";
import { formatPHP } from "@/lib/format";
import { useCatalog, type Catalog } from "./use-catalog";

const PRODUCTS_MODULE = MODULE_BY_PATH.get("products")!;

export function ProductsPage() {
  const catalog = useCatalog();
  // Demo mode keeps the existing local screen; API mode uses live data.
  if (!catalog.apiMode) return <ModulePage module={PRODUCTS_MODULE} />;
  return <ApiProducts catalog={catalog} />;
}

function ApiProducts({ catalog }: { catalog: Catalog }) {
  const { can } = useSession();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalog.products.filter(
      (product) =>
        (!category || product.category?.id === category) &&
        (!status || product.status === status) &&
        (!needle || `${product.sku} ${product.name}`.toLowerCase().includes(needle))
    );
  }, [catalog.products, query, category, status]);

  const active = catalog.products.filter((product) => product.status === "Active").length;
  const categoryCount = new Set(catalog.products.map((product) => product.category?.name).filter(Boolean)).size;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Master data</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Products
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
              Live API
            </span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Product catalog, pricing and reorder thresholds from the Northstar API.
          </p>
        </div>
        {can("product.create") ? (
          <Link href="/products/new" className="btn-primary">
            <IconPlus className="size-3.5" />
            New product
          </Link>
        ) : null}
      </header>

      {catalog.loading ? (
        <SkeletonTable />
      ) : catalog.error ? (
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{catalog.error}</p>
          <Button variant="secondary" className="mt-3" onClick={catalog.reload}>
            Try again
          </Button>
        </section>
      ) : (
        <>
          <section aria-label="Products summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Products", value: String(catalog.products.length), hint: "In the catalog" },
              { label: "Active", value: String(active), hint: "Usable in transactions" },
              { label: "Inactive", value: String(catalog.products.length - active), hint: "Archived or disabled" },
              { label: "Categories", value: String(categoryCount), hint: "Classified products" },
            ].map((stat) => (
              <article key={stat.label} className="card p-4">
                <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
                <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
                <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
              </article>
            ))}
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
              <div className="relative">
                <IconSearch className="pointer-events-none absolute left-2.5 top-2.5 size-[15px] text-ink-4" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search SKU or product"
                  aria-label="Search products"
                  className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-60"
                />
              </div>
              <span className="w-40">
                <Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category" className="h-9 text-[12px]">
                  <option value="">All categories</option>
                  {catalog.categories.map((entry) => (
                    <option key={entry.id} value={entry.id}>{entry.name}</option>
                  ))}
                </Select>
              </span>
              <span className="w-36">
                <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className="h-9 text-[12px]">
                  <option value="">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </Select>
              </span>
              <p className="ml-auto text-[11.5px] font-medium text-ink-3">
                <b className="text-ink-2">{rows.length}</b> of {catalog.products.length}
              </p>
            </div>

            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse">
                <caption className="sr-only">Products from the Northstar API</caption>
                <thead>
                  <tr>
                    {["SKU", "Product", "Category", "Unit", "Selling price", "Status"].map((label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 4 ? "text-right" : ""}`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No products match the current filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((product) => (
                      <tr key={product.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                          <Link href={`/products/${product.id}`} className="text-[12px] font-bold hover:text-primary">
                            {product.sku}
                          </Link>
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{product.name}</td>
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">
                          {product.category?.name ?? "—"}
                        </td>
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">
                          {product.uom?.code ?? "—"}
                        </td>
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">
                          {formatPHP(product.sellingPrice)}
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5">
                          <StatusBadge status={product.status} size="sm" />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
