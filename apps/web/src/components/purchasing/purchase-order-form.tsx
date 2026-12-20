"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { RecordForm } from "@/components/module/record-form";
import { NoPermission } from "@/components/module/no-permission";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconPlus, IconX } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { catalogApi, type ApiProduct, type ApiParty } from "@/lib/catalog-api";
import { hrApi, type ApiBranch } from "@/lib/hr-api";
import { purchasingApi } from "@/lib/purchasing-api";
import { formatPHP } from "@/lib/format";

const PURCHASING_MODULE = MODULE_BY_PATH.get("purchase-orders")!;

interface LineDraft {
  productId: string;
  quantity: string;
  unitCost: string;
}

const EMPTY_LINE: LineDraft = { productId: "", quantity: "1", unitCost: "" };

export function PurchaseOrderFormRoute() {
  const { apiUser, token, can } = useSession();
  if (!can("purchase_order.create")) {
    return <NoPermission permission="purchase_order.create" backHref="/purchase-orders" backLabel="Purchase Orders" />;
  }
  if (apiUser && token) return <ApiPurchaseOrderForm token={token} />;
  return <RecordForm module={PURCHASING_MODULE} />;
}

function ApiPurchaseOrderForm({ token }: { token: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [suppliers, setSuppliers] = useState<ApiParty[]>([]);
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [ready, setReady] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [terms, setTerms] = useState("Net 30");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([{ ...EMPTY_LINE }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([catalogApi.suppliers(token), hrApi.branches(token), catalogApi.products(token)])
      .then(([supplierList, branchList, productList]) => {
        if (cancelled) return;
        setSuppliers(supplierList);
        setBranches(branchList);
        setProducts(productList.items);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setErrors({ form: "Could not load the form data. Is the API running?" });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const setLine = (index: number, patch: Partial<LineDraft>) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const total = lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitCost || 0), 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!supplierId) next.supplierId = "Choose a supplier.";
    if (!warehouseId) next.warehouseId = "Choose a destination warehouse.";
    lines.forEach((line, index) => {
      if (!line.productId) next[`line-${index}`] = "Choose a product.";
      else if (!Number.isInteger(Number(line.quantity)) || Number(line.quantity) < 1) next[`line-${index}`] = "Quantity must be a whole number of at least 1.";
      else if (line.unitCost === "" || Number(line.unitCost) < 0) next[`line-${index}`] = "Enter a unit cost of zero or more.";
    });
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const created = await purchasingApi.createOrder(token, {
        supplierId,
        warehouseId,
        expectedDate: expectedDate || undefined,
        terms,
        notes: notes.trim() || undefined,
        lines: lines.map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity),
          unitCost: Number(line.unitCost),
        })),
      });
      toast({ title: `${created.number} created`, description: "Draft purchase order saved to the API." });
      router.push(`/purchase-orders/${created.number}`);
    } catch (cause) {
      setErrors({ form: cause instanceof ApiError ? cause.message : "Could not create the purchase order." });
      setSaving(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/purchase-orders" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Purchase Orders
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">New purchase order</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Saved as a Draft through the Northstar API. Submitting it for approval is the next step.
        </p>
      </header>

      {!ready && !errors.form ? (
        <div className="card p-5">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="mt-3 h-10 w-full" />
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {errors.form ? (
            <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">{errors.form}</p>
          ) : null}

          <section className="card p-5">
            <h2 className="text-[16px] font-extrabold tracking-tight">Order details</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Supplier" htmlFor="po-supplier" required error={errors.supplierId}>
                <Select id="po-supplier" value={supplierId} onChange={(event) => { setSupplierId(event.target.value); setErrors((c) => ({ ...c, supplierId: "" })); }}>
                  <option value="">Select a supplier…</option>
                  {suppliers.map((entry) => (<option key={entry.id} value={entry.id}>{entry.code} · {entry.name}</option>))}
                </Select>
              </Field>
              <Field label="Destination warehouse" htmlFor="po-warehouse" required error={errors.warehouseId}>
                <Select id="po-warehouse" value={warehouseId} onChange={(event) => { setWarehouseId(event.target.value); setErrors((c) => ({ ...c, warehouseId: "" })); }}>
                  <option value="">Select a warehouse…</option>
                  {branches.flatMap((branch) =>
                    branch.warehouses.map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {branch.code}</option>
                    ))
                  )}
                </Select>
              </Field>
              <Field label="Expected delivery" htmlFor="po-date">
                <Input id="po-date" type="date" value={expectedDate} onChange={(event) => setExpectedDate(event.target.value)} />
              </Field>
              <Field label="Payment terms" htmlFor="po-terms">
                <Select id="po-terms" value={terms} onChange={(event) => setTerms(event.target.value)}>
                  {["Net 15", "Net 30", "Net 45", "COD"].map((option) => (<option key={option} value={option}>{option}</option>))}
                </Select>
              </Field>
              <Field label="Notes" htmlFor="po-notes" className="sm:col-span-2">
                <Textarea id="po-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
              <h2 className="text-[16px] font-extrabold tracking-tight">Line items</h2>
              <Button size="sm" variant="secondary" onClick={() => setLines((current) => [...current, { ...EMPTY_LINE }])}>
                <IconPlus className="size-3" />
                Add line
              </Button>
            </div>
            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse">
                <caption className="sr-only">Purchase order line items</caption>
                <thead>
                  <tr>
                    {["Product", "Quantity", "Unit cost", "Line total", ""].map((label, index) => (
                      <th key={label || "remove"} scope="col" className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 0 && index < 4 ? "text-right" : ""}`}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => (
                    <tr key={index}>
                      <td className="border-b border-line-soft px-3 py-2.5">
                        <Select
                          aria-label={`Product for line ${index + 1}`}
                          value={line.productId}
                          onChange={(event) => {
                            const product = products.find((entry) => entry.id === event.target.value);
                            setLine(index, { productId: event.target.value, unitCost: product ? String(product.purchaseCost ?? product.sellingPrice) : "" });
                            setErrors((c) => ({ ...c, [`line-${index}`]: "" }));
                          }}
                          className="h-9 text-[12px]"
                        >
                          <option value="">Select product…</option>
                          {products.map((product) => (<option key={product.id} value={product.id}>{product.sku} · {product.name}</option>))}
                        </Select>
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right">
                        <Input aria-label={`Quantity for line ${index + 1}`} type="number" min="1" step="1" value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })} className="ml-auto h-9 w-20 text-right" />
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right">
                        <Input aria-label={`Unit cost for line ${index + 1}`} type="number" min="0" step="0.01" value={line.unitCost} onChange={(event) => setLine(index, { unitCost: event.target.value })} className="ml-auto h-9 w-28 text-right" />
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">
                        {formatPHP(Number(line.quantity || 0) * Number(line.unitCost || 0))}
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right">
                        <button
                          type="button"
                          aria-label={`Remove line ${index + 1}`}
                          disabled={lines.length === 1}
                          onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                          className="grid size-8 place-items-center rounded-lg text-ink-4 transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-40"
                        >
                          <IconX className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="px-3 py-3 text-[12px] font-extrabold" colSpan={3}>Total</td>
                    <td className="px-3 py-3 text-right text-[13px] font-extrabold">{formatPHP(total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            {lines.some((_, index) => errors[`line-${index}`]) ? (
              <p role="alert" className="px-5 pb-3 text-[11.5px] font-semibold text-danger">
                {lines.map((_, index) => errors[`line-${index}`]).find(Boolean)}
              </p>
            ) : null}
          </section>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link href="/purchase-orders" className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">Cancel</Link>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Create draft PO"}</Button>
          </div>
        </form>
      )}
    </main>
  );
}
