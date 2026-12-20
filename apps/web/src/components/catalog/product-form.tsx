"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { RecordForm } from "@/components/module/record-form";
import { RecordMissing } from "@/components/module/record-missing";
import { NoPermission } from "@/components/module/no-permission";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { catalogApi, type ApiProduct } from "@/lib/catalog-api";
import { useCatalog, type Catalog } from "./use-catalog";

const PRODUCTS_MODULE = MODULE_BY_PATH.get("products")!;

export function ProductFormRoute({ id }: { id?: string }) {
  const catalog = useCatalog();
  const { can } = useSession();
  if (!can("product.create")) return <NoPermission permission="product.create" backHref="/products" backLabel="Products" />;
  if (!catalog.apiMode) {
    const initial = id ? PRODUCTS_MODULE.rows.find((entry) => entry.id === id) : undefined;
    return <RecordForm module={PRODUCTS_MODULE} initial={initial} />;
  }
  return <ApiProductForm id={id} catalog={catalog} />;
}

function ApiProductForm({ id, catalog }: { id?: string; catalog: Catalog }) {
  const initial = id ? catalog.products.find((entry) => entry.id === id) : undefined;

  if (id && catalog.loading && !initial) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-72 w-full" />
      </main>
    );
  }
  if (id && !initial) return <RecordMissing backHref="/products" backLabel="Back to Products" />;

  return <ProductFormFields key={initial?.id ?? "new"} catalog={catalog} initial={initial} />;
}

interface Fields {
  sku: string;
  name: string;
  categoryId: string;
  uomId: string;
  sellingPrice: string;
  purchaseCost: string;
  reorderLevel: string;
  status: string;
  description: string;
}

function ProductFormFields({ catalog, initial }: { catalog: Catalog; initial?: ApiProduct }) {
  const router = useRouter();
  const { toast } = useToast();
  const [fields, setFields] = useState<Fields>({
    sku: initial?.sku ?? "",
    name: initial?.name ?? "",
    categoryId: initial?.category?.id ?? "",
    uomId: initial?.uom?.id ?? "",
    sellingPrice: initial ? String(initial.sellingPrice) : "",
    purchaseCost: initial?.purchaseCost === null || initial?.purchaseCost === undefined ? "" : String(initial.purchaseCost),
    reorderLevel: initial ? String(initial.reorderLevel) : "0",
    status: initial?.status ?? "Active",
    description: initial?.description ?? "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);

  function set<K extends keyof Fields>(key: K, value: string) {
    setFields((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!catalog.token) return;

    const next: Partial<Record<keyof Fields, string>> = {};
    if (!initial && fields.sku.trim().length < 2) next.sku = "SKU must be at least 2 characters.";
    if (fields.name.trim().length < 2) next.name = "Name must be at least 2 characters.";
    if (fields.sellingPrice === "" || Number(fields.sellingPrice) < 0) next.sellingPrice = "Enter a price of zero or more.";
    if (fields.purchaseCost !== "" && Number(fields.purchaseCost) < 0) next.purchaseCost = "Cost cannot be negative.";
    if (fields.reorderLevel !== "" && (!Number.isInteger(Number(fields.reorderLevel)) || Number(fields.reorderLevel) < 0)) {
      next.reorderLevel = "Reorder level must be a whole number.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const payload = {
      name: fields.name.trim(),
      categoryId: fields.categoryId || undefined,
      uomId: fields.uomId || undefined,
      sellingPrice: Number(fields.sellingPrice),
      purchaseCost: fields.purchaseCost === "" ? undefined : Number(fields.purchaseCost),
      reorderLevel: fields.reorderLevel === "" ? 0 : Number(fields.reorderLevel),
      status: fields.status,
      description: fields.description.trim() || undefined,
    };

    setSaving(true);
    try {
      if (initial) {
        await catalogApi.updateProduct(catalog.token, initial.id, payload);
        toast({ title: `${fields.name} updated`, description: "Saved to the Northstar API." });
      } else {
        await catalogApi.createProduct(catalog.token, { ...payload, sku: fields.sku.trim() });
        toast({ title: `${fields.name} created`, description: "Saved to the Northstar API." });
      }
      catalog.reload();
      router.push("/products");
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 409) setErrors({ sku: cause.message });
        else setFormError(cause.message);
      } else {
        setFormError("Could not save the product. Check that the API is running.");
      }
      setSaving(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/products" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Products
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">
          {initial ? "Edit product" : "New product"}
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {initial ? `Editing ${initial.sku}.` : "Catalog data only; stock lives in the inventory module."} Saved to the Northstar API.
        </p>
      </header>

      <form onSubmit={submit} className="card p-5" noValidate>
        {formError ? (
          <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
            {formError}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="SKU" htmlFor="product-sku" required={!initial} error={errors.sku} hint={initial ? "The SKU cannot be changed." : undefined}>
            <Input id="product-sku" value={fields.sku} disabled={Boolean(initial)} onChange={(event) => set("sku", event.target.value.toUpperCase())} placeholder="e.g. LOG-M186" />
          </Field>
          <Field label="Product name" htmlFor="product-name" required error={errors.name}>
            <Input id="product-name" value={fields.name} onChange={(event) => set("name", event.target.value)} />
          </Field>
          <Field label="Category" htmlFor="product-category">
            <Select id="product-category" value={fields.categoryId} onChange={(event) => set("categoryId", event.target.value)}>
              <option value="">Uncategorized</option>
              {catalog.categories.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Unit of measure" htmlFor="product-uom">
            <Select id="product-uom" value={fields.uomId} onChange={(event) => set("uomId", event.target.value)}>
              <option value="">Not set</option>
              {catalog.units.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.code} · {entry.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Selling price (PHP)" htmlFor="product-price" required error={errors.sellingPrice}>
            <Input id="product-price" type="number" min="0" step="0.01" value={fields.sellingPrice} onChange={(event) => set("sellingPrice", event.target.value)} />
          </Field>
          <Field label="Purchase cost (PHP)" htmlFor="product-cost" error={errors.purchaseCost}>
            <Input id="product-cost" type="number" min="0" step="0.01" value={fields.purchaseCost} onChange={(event) => set("purchaseCost", event.target.value)} />
          </Field>
          <Field label="Reorder level" htmlFor="product-reorder" error={errors.reorderLevel}>
            <Input id="product-reorder" type="number" min="0" step="1" value={fields.reorderLevel} onChange={(event) => set("reorderLevel", event.target.value)} />
          </Field>
          <Field label="Status" htmlFor="product-status">
            <Select id="product-status" value={fields.status} onChange={(event) => set("status", event.target.value)}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </Field>
          <Field label="Description" htmlFor="product-description" className="sm:col-span-2">
            <Textarea id="product-description" value={fields.description} onChange={(event) => set("description", event.target.value)} />
          </Field>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-4">
          <Link href="/products" className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">
            Cancel
          </Link>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : initial ? "Save product" : "Create product"}
          </Button>
        </div>
      </form>
    </main>
  );
}
