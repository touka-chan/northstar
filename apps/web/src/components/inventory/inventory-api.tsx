"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ApiError } from "@/lib/api";
import { inventoryApi, type ApiBalance, type ApiMovement } from "@/lib/inventory-api";
import { useSession } from "@/components/session-provider";
import { useScope } from "@/components/scope-provider";
import { branchCodePrefix } from "@/lib/scope";
import { RecordForm } from "@/components/module/record-form";
import { RecordMissing } from "@/components/module/record-missing";
import { NoPermission } from "@/components/module/no-permission";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconSearch } from "@/components/ui/icons";
import { formatInt } from "@/lib/format";

const INVENTORY_MODULE = MODULE_BY_PATH.get("inventory")!;

function useBalances() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [balances, setBalances] = useState<ApiBalance[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    inventoryApi
      .balances(token)
      .then((data) => {
        if (!cancelled) setBalances(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load inventory.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  return { apiMode, token, balances, loading, error, reload: () => setVersion((current) => current + 1) };
}

/* ------------------------------------------------------------------ */
/* Balances list                                                      */
/* ------------------------------------------------------------------ */

export function ApiInventoryPage() {
  const data = useBalances();
  const { can } = useSession();
  const { branch } = useScope();
  const [query, setQuery] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [status, setStatus] = useState("");

  const warehouseOptions = useMemo(
    () => Array.from(new Set(data.balances.map((entry) => entry.warehouse.code))).sort(),
    [data.balances]
  );

  // The sidebar branch selector applies here: a company-wide user sees every
  // branch from the API, so the selection narrows the list by warehouse code.
  const scoped = useMemo(
    () => (branch === "all" ? data.balances : data.balances.filter((entry) => branchCodePrefix(entry.warehouse.code) === branch)),
    [data.balances, branch]
  );

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scoped.filter(
      (entry) =>
        (!warehouse || entry.warehouse.code === warehouse) &&
        (!status || entry.status === status) &&
        (!needle || `${entry.product.sku} ${entry.product.name}`.toLowerCase().includes(needle))
    );
  }, [scoped, query, warehouse, status]);

  const totals = scoped.reduce(
    (sum, entry) => ({
      onHand: sum.onHand + entry.onHand,
      reserved: sum.reserved + entry.reserved,
      available: sum.available + entry.available,
    }),
    { onHand: 0, reserved: 0, available: 0 }
  );
  const attention = scoped.filter((entry) => entry.status !== "In Stock").length;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Inventory</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Stock Balances
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
              Live API
            </span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            On-hand is physical stock; available is on-hand minus reservations (SRS §8.3).
          </p>
        </div>
        {can("inventory.adjust") ? (
          <Link href="/inventory/new" className="btn-primary">
            Adjust stock
          </Link>
        ) : null}
      </header>

      {data.loading ? (
        <SkeletonTable />
      ) : data.error ? (
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{data.error}</p>
          <Button variant="secondary" className="mt-3" onClick={data.reload}>Try again</Button>
        </section>
      ) : (
        <>
          <section aria-label="Inventory summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "On hand", value: `${formatInt(totals.onHand)} units`, hint: "Across all warehouses" },
              { label: "Reserved", value: `${formatInt(totals.reserved)} units`, hint: "Allocated to confirmed demand" },
              { label: "Available", value: `${formatInt(totals.available)} units`, hint: "Eligible for new orders" },
              { label: "Needs attention", value: String(attention), hint: "Low or out of stock" },
            ].map((stat) => (
              <article key={stat.label} className="card p-4">
                <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
                <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{stat.value}</p>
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
                  aria-label="Search stock"
                  className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-60"
                />
              </div>
              <span className="w-36">
                <Select value={warehouse} onChange={(event) => setWarehouse(event.target.value)} aria-label="Filter by warehouse" className="h-9 text-[12px]">
                  <option value="">All warehouses</option>
                  {warehouseOptions.map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </Select>
              </span>
              <span className="w-36">
                <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by stock status" className="h-9 text-[12px]">
                  <option value="">All statuses</option>
                  <option value="In Stock">In Stock</option>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Out of Stock">Out of Stock</option>
                </Select>
              </span>
              <p className="ml-auto text-[11.5px] font-medium text-ink-3">
                <b className="text-ink-2">{rows.length}</b> of {data.balances.length}
              </p>
            </div>

            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <caption className="sr-only">Stock balances from the Northstar API</caption>
                <thead>
                  <tr>
                    {["Product", "Warehouse", "On hand", "Reserved", "Available", "Status"].map((label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 1 && index < 5 ? "text-right" : ""}`}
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
                        No stock rows match the current filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="border-b border-line-soft px-3 py-2.5">
                          <Link href={`/inventory/${entry.id}`} className="block text-[12.5px] font-bold hover:text-primary">
                            {entry.product.name}
                          </Link>
                          <span className="block text-[10.5px] font-medium text-ink-3">{entry.product.sku}</span>
                        </td>
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">
                          {entry.warehouse.code}
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatInt(entry.onHand)}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(entry.reserved)}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{formatInt(entry.available)}</td>
                        <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={entry.status} size="sm" /></td>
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

/* ------------------------------------------------------------------ */
/* Stock detail with the real ledger                                  */
/* ------------------------------------------------------------------ */

export function ApiStockDetail({ id }: { id: string }) {
  const data = useBalances();
  const balance = data.balances.find((entry) => entry.id === id);
  const [movements, setMovements] = useState<ApiMovement[]>([]);
  const [movementError, setMovementError] = useState<string>();

  useEffect(() => {
    if (!balance || !data.token) return;
    let cancelled = false;
    inventoryApi
      .movements(data.token, { productId: balance.product.id, warehouse: balance.warehouse.code })
      .then((result) => {
        if (!cancelled) setMovements(result.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setMovementError(cause instanceof ApiError ? cause.message : "Could not load movements.");
      });
    return () => {
      cancelled = true;
    };
  }, [balance, data.token]);

  if (data.loading && !balance) return <SkeletonTable />;
  if (!balance) return <RecordMissing backHref="/inventory" backLabel="Back to Inventory" />;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/inventory" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Inventory
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{balance.product.name}</h1>
          <StatusBadge status={balance.status} />
        </div>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {balance.product.sku} · {balance.warehouse.code} · reorder level {balance.product.reorderLevel}
        </p>
      </header>

      <section aria-label="Stock breakdown" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "On hand", value: formatInt(balance.onHand), hint: "Physical stock" },
          { label: "Reserved", value: formatInt(balance.reserved), hint: "Allocated, not dispatched" },
          { label: "Available", value: formatInt(balance.available), hint: "On hand − reserved" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[22px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden" aria-label="Stock movement ledger">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <h2 className="text-[16px] font-extrabold tracking-tight">Movement history</h2>
          <p className="text-[11.5px] font-medium text-ink-3">Append-only; corrections use compensating movements (BR-010).</p>
        </div>
        {movementError ? (
          <p className="px-5 pb-4 text-[12px] font-semibold text-danger">{movementError}</p>
        ) : (
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse">
              <caption className="sr-only">Chronological stock movements with running balance</caption>
              <thead>
                <tr>
                  {["Date", "Type", "Reference", "Actor", "Change", "Balance"].map((label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index > 3 ? "text-right" : ""}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-[12.5px] font-medium text-ink-3">
                      No movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  movements.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">
                        {new Date(entry.postedAt).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{entry.movementType}</td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">{entry.reference ?? entry.reason ?? entry.sourceType}</td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">{entry.actor}</td>
                      <td className={`border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold ${entry.quantity > 0 ? "text-success" : "text-danger"}`}>
                        {entry.quantity > 0 ? "+" : ""}{formatInt(entry.quantity)}
                      </td>
                      <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{formatInt(entry.balanceAfter)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Adjustment form                                                    */
/* ------------------------------------------------------------------ */

export function AdjustmentFormRoute() {
  const data = useBalances();
  if (!data.apiMode) return <RecordForm module={INVENTORY_MODULE} />;
  return <ApiAdjustmentForm data={data} />;
}

function ApiAdjustmentForm({ data }: { data: ReturnType<typeof useBalances> }) {
  const router = useRouter();
  const { can } = useSession();
  const { toast } = useToast();
  const idempotencyKey = useRef<string>(globalThis.crypto?.randomUUID?.() ?? `adj-${Date.now()}`);
  const [balanceId, setBalanceId] = useState("");
  const [type, setType] = useState<"increase" | "decrease">("increase");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  if (!can("inventory.adjust")) {
    return <NoPermission permission="inventory.adjust" backHref="/inventory" backLabel="Inventory" />;
  }

  const selected = data.balances.find((entry) => entry.id === balanceId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!data.token || !selected) return;
    const value = Number(quantity);
    const next: Record<string, string> = {};
    if (!selected) next.balance = "Choose a stock item.";
    if (!Number.isInteger(value) || value < 1) next.quantity = "Enter a whole quantity of at least 1.";
    else if (type === "decrease" && value > selected.onHand) next.quantity = `Only ${selected.onHand} on hand.`;
    if (reason.trim().length < 5) next.reason = "Give a reason of at least 5 characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const result = await inventoryApi.adjust(data.token, {
        productId: selected.product.id,
        warehouseId: selected.warehouse.id,
        type,
        quantity: value,
        reason: reason.trim(),
        reference: reference.trim() || undefined,
        idempotencyKey: idempotencyKey.current,
      });
      toast({
        title: `${result.product.sku} adjusted`,
        description: `${result.quantity > 0 ? "+" : ""}${result.quantity} · new on-hand ${result.onHand} at ${result.warehouse.code}.`,
      });
      router.push("/inventory");
    } catch (cause) {
      if (cause instanceof ApiError) setErrors({ form: cause.message });
      else setErrors({ form: "Could not post the adjustment." });
      setSaving(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/inventory" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Inventory
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">Adjust stock</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Posts a movement to the ledger. High-risk adjustments require approval in production.
        </p>
      </header>

      <form onSubmit={submit} noValidate className="card p-5">
        {errors.form ? (
          <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
            {errors.form}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Stock item" htmlFor="adj-balance" required error={errors.balance} className="sm:col-span-2">
            <Select id="adj-balance" value={balanceId} onChange={(event) => setBalanceId(event.target.value)}>
              <option value="">Select product and warehouse…</option>
              {data.balances.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.product.sku} · {entry.product.name} @ {entry.warehouse.code} ({entry.onHand} on hand)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Adjustment type" htmlFor="adj-type">
            <Select id="adj-type" value={type} onChange={(event) => setType(event.target.value as "increase" | "decrease")}>
              <option value="increase">Increase</option>
              <option value="decrease">Decrease</option>
            </Select>
          </Field>
          <Field
            label="Quantity"
            htmlFor="adj-qty"
            required
            error={errors.quantity}
            hint={selected ? `On hand: ${selected.onHand} · reserved: ${selected.reserved}` : undefined}
          >
            <Input id="adj-qty" type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          </Field>
          <Field label="Reference" htmlFor="adj-ref">
            <Input id="adj-ref" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="e.g. ADJ-2026-0019" />
          </Field>
          <Field label="Reason" htmlFor="adj-reason" required error={errors.reason} className="sm:col-span-2">
            <Textarea id="adj-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Damaged units found during cycle count" />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-4">
          <Link href="/inventory" className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">Cancel</Link>
          <Button type="submit" disabled={saving || !selected}>{saving ? "Posting…" : "Post adjustment"}</Button>
        </div>
      </form>
    </main>
  );
}
