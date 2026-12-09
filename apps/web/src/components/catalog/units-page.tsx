"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { catalogApi } from "@/lib/catalog-api";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { CatalogState, LiveApiBadge, ModulePage, UNITS_MODULE, useCatalog, type Catalog } from "./catalog-ui";

export function UnitsPage() {
  const catalog = useCatalog();
  if (!catalog.apiMode) return <ModulePage module={UNITS_MODULE} />;
  return <ApiUnits catalog={catalog} />;
}

function ApiUnits({ catalog }: { catalog: Catalog }) {
  const { can } = useSession();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [precision, setPrecision] = useState("0");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!catalog.token) return;
    if (code.trim().length < 1 || name.trim().length < 1) {
      setError("Code and name are required.");
      return;
    }
    setSaving(true);
    try {
      await catalogApi.createUnit(catalog.token, {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        precision: Number(precision),
      });
      toast({ title: "Unit created", description: "Saved to the Northstar API." });
      setOpen(false);
      setCode("");
      setName("");
      setPrecision("0");
      setError(undefined);
      catalog.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the unit.");
    } finally {
      setSaving(false);
    }
  }

  const linked = catalog.units.reduce((sum, entry) => sum + entry.products, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Master data</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Units of Measure
            <LiveApiBadge />
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">Quantity units and decimal precision.</p>
        </div>
        {can("product.create") ? (
          <Button onClick={() => setOpen(true)}>
            <IconPlus className="size-3.5" />
            New unit
          </Button>
        ) : null}
      </header>

      <CatalogState catalog={catalog} />

      {!catalog.loading && !catalog.error ? (
        <>
          <section aria-label="Units summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Units", value: String(catalog.units.length), hint: "Available to products" },
              { label: "Decimal units", value: String(catalog.units.filter((entry) => entry.precision > 0).length), hint: "Allow fractional quantities" },
              { label: "In use", value: String(catalog.units.filter((entry) => entry.products > 0).length), hint: "Linked to products" },
              { label: "Products linked", value: String(linked), hint: "Across all units" },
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
              <table className="w-full min-w-[560px] border-collapse">
                <caption className="sr-only">Units of measure</caption>
                <thead>
                  <tr>
                    {["Code", "Unit", "Precision", "Products", "Status"].map((label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 2 || index === 3 ? "text-right" : ""}`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {catalog.units.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No units yet.
                      </td>
                    </tr>
                  ) : (
                    catalog.units.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-bold">{entry.code}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.name}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-semibold">{entry.precision}</td>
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
        title="New unit of measure"
        description="Precision is the number of decimals allowed for quantities in this unit."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Create unit"}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" htmlFor="unit-code" required>
            <Input
              id="unit-code"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase());
                setError(undefined);
              }}
              placeholder="e.g. PC"
            />
          </Field>
          <Field label="Name" htmlFor="unit-name" required error={error}>
            <Input
              id="unit-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(undefined);
              }}
              placeholder="e.g. Piece"
            />
          </Field>
          <Field label="Decimal precision" htmlFor="unit-precision" hint="0 = whole quantities only" className="sm:col-span-2">
            <Input
              id="unit-precision"
              type="number"
              min="0"
              max="6"
              value={precision}
              onChange={(event) => setPrecision(event.target.value)}
            />
          </Field>
        </div>
      </Dialog>
    </main>
  );
}
