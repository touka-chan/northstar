"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { catalogApi } from "@/lib/catalog-api";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { CATEGORIES_MODULE, CatalogState, LiveApiBadge, ModulePage, useCatalog, type Catalog } from "./catalog-ui";

export function CategoriesPage() {
  const catalog = useCatalog();
  if (!catalog.apiMode) return <ModulePage module={CATEGORIES_MODULE} />;
  return <ApiCategories catalog={catalog} />;
}

function ApiCategories({ catalog }: { catalog: Catalog }) {
  const { can } = useSession();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const parentName = (id: string | null) => catalog.categories.find((entry) => entry.id === id)?.name;

  async function submit() {
    if (!catalog.token) return;
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      await catalogApi.createCategory(catalog.token, { name: name.trim(), parentId: parentId || undefined });
      toast({ title: "Category created", description: "Saved to the Northstar API." });
      setOpen(false);
      setName("");
      setParentId("");
      setError(undefined);
      catalog.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the category.");
    } finally {
      setSaving(false);
    }
  }

  const totalProducts = catalog.categories.reduce((sum, entry) => sum + entry.products, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Master data</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Categories
            <LiveApiBadge />
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">Product classification, two levels deep.</p>
        </div>
        {can("product.create") ? (
          <Button onClick={() => setOpen(true)}>
            <IconPlus className="size-3.5" />
            New category
          </Button>
        ) : null}
      </header>

      <CatalogState catalog={catalog} />

      {!catalog.loading && !catalog.error ? (
        <>
          <section aria-label="Categories summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Categories", value: String(catalog.categories.length), hint: "In the catalog" },
              { label: "Products classified", value: String(totalProducts), hint: "Linked to a category" },
              { label: "Top-level", value: String(catalog.categories.filter((entry) => entry.parentId === null).length), hint: "No parent" },
              { label: "Inactive", value: String(catalog.categories.filter((entry) => entry.status !== "Active").length), hint: "Hidden from new records" },
            ].map((stat) => (
              <article key={stat.label} className="card p-4">
                <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
                <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
                <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
              </article>
            ))}
          </section>

          <section className="card overflow-hidden">
            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse">
                <caption className="sr-only">Product categories</caption>
                <thead>
                  <tr>
                    {["Category", "Parent", "Products", "Status"].map((label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 2 ? "text-right" : ""}`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {catalog.categories.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No categories yet.
                      </td>
                    </tr>
                  ) : (
                    catalog.categories.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-bold">{entry.name}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">
                          {parentName(entry.parentId) ?? "—"}
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{entry.products}</td>
                        <td className="border-b border-line-soft px-3 py-2.5">
                          <StatusBadge status={entry.status} size="sm" />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="New category"
        description="Categories group products. A category can have a parent."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Create category"}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Name" htmlFor="category-name" required error={error}>
            <Input
              id="category-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(undefined);
              }}
              placeholder="e.g. Peripherals"
            />
          </Field>
          <Field label="Parent category" htmlFor="category-parent">
            <Select id="category-parent" value={parentId} onChange={(event) => setParentId(event.target.value)}>
              <option value="">No parent (top level)</option>
              {catalog.categories.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </Select>
          </Field>
        </div>
      </Dialog>
    </main>
  );
}
