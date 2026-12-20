"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { MODULE_BY_PATH, type ModuleDef } from "@/lib/modules";
import type { Permission } from "@/lib/access";
import { ApiError } from "@/lib/api";
import { catalogApi, type ApiParty } from "@/lib/catalog-api";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordMissing } from "@/components/module/record-missing";
import { NoPermission } from "@/components/module/no-permission";
import { RecordForm } from "@/components/module/record-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconPlus, IconSearch } from "@/components/ui/icons";
import { useParties, type Parties } from "./use-parties";

const TERMS = ["Net 15", "Net 30", "Net 45", "COD"];

interface Config {
  kind: "suppliers" | "customers";
  title: string;
  singular: string;
  description: string;
  module: ModuleDef;
  writePermission: Permission;
}

const SUPPLIERS: Config = {
  kind: "suppliers",
  title: "Suppliers",
  singular: "Supplier",
  description: "Supplier master records, contacts and payment terms.",
  module: MODULE_BY_PATH.get("suppliers")!,
  writePermission: "supplier.create",
};

const CUSTOMERS: Config = {
  kind: "customers",
  title: "Customers",
  singular: "Customer",
  description: "Customer master records, contacts and credit terms.",
  module: MODULE_BY_PATH.get("customers")!,
  writePermission: "customer.create",
};

export function SuppliersPage() {
  return <PartyList config={SUPPLIERS} />;
}
export function SupplierDetail({ id }: { id: string }) {
  return <PartyDetail config={SUPPLIERS} id={id} />;
}
export function SupplierForm({ id }: { id?: string }) {
  return <PartyForm config={SUPPLIERS} id={id} />;
}
export function CustomersPage() {
  return <PartyList config={CUSTOMERS} />;
}
export function CustomerDetail({ id }: { id: string }) {
  return <PartyDetail config={CUSTOMERS} id={id} />;
}
export function CustomerForm({ id }: { id?: string }) {
  return <PartyForm config={CUSTOMERS} id={id} />;
}

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

function PartyList({ config }: { config: Config }) {
  const parties = useParties(config.kind);
  if (!parties.apiMode) return <ModulePage module={config.module} />;
  return <ApiPartyList config={config} parties={parties} />;
}

function ApiPartyList({ config, parties }: { config: Config; parties: Parties }) {
  const { can } = useSession();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return parties.rows.filter(
      (entry) =>
        (!status || entry.status === status) &&
        (!needle || `${entry.code} ${entry.name} ${entry.contactPerson ?? ""}`.toLowerCase().includes(needle))
    );
  }, [parties.rows, query, status]);

  const active = parties.rows.filter((entry) => entry.status === "Active").length;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Master data</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            {config.title}
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
              Live API
            </span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">{config.description}</p>
        </div>
        {can(config.writePermission) ? (
          <Link href={`/${config.kind}/new`} className="btn-primary">
            <IconPlus className="size-3.5" />
            New {config.singular.toLowerCase()}
          </Link>
        ) : null}
      </header>

      {parties.loading ? (
        <SkeletonTable />
      ) : parties.error ? (
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{parties.error}</p>
          <Button variant="secondary" className="mt-3" onClick={parties.reload}>Try again</Button>
        </section>
      ) : (
        <>
          <section aria-label={`${config.title} summary`} className="grid gap-4 sm:grid-cols-3">
            {[
              { label: config.title, value: String(parties.rows.length), hint: "In the master list" },
              { label: "Active", value: String(active), hint: `Usable in new ${config.kind === "suppliers" ? "orders" : "sales"}` },
              { label: "Inactive", value: String(parties.rows.length - active), hint: "Blocked from new records" },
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
                  placeholder={`Search ${config.title.toLowerCase()}`}
                  aria-label={`Search ${config.title.toLowerCase()}`}
                  className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-60"
                />
              </div>
              <span className="w-36">
                <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className="h-9 text-[12px]">
                  <option value="">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </Select>
              </span>
              <p className="ml-auto text-[11.5px] font-medium text-ink-3">
                <b className="text-ink-2">{rows.length}</b> of {parties.rows.length}
              </p>
            </div>

            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse">
                <caption className="sr-only">{config.title} from the Northstar API</caption>
                <thead>
                  <tr>
                    {["Code", "Name", "Contact", "Terms", "Status"].map((label) => (
                      <th key={label} scope="col" className="border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No {config.title.toLowerCase()} match the current filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                          <Link href={`/${config.kind}/${entry.id}`} className="text-[12px] font-bold hover:text-primary">
                            {entry.code}
                          </Link>
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.name}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">
                          {entry.contactPerson ?? "—"}
                        </td>
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11.5px] font-bold text-ink-2">
                          {entry.terms ?? "—"}
                        </td>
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
      )}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                             */
/* ------------------------------------------------------------------ */

function PartyDetail({ config, id }: { config: Config; id: string }) {
  const parties = useParties(config.kind);
  if (!parties.apiMode) {
    const found = config.module.rows.find((entry) => entry.id === id) ?? config.module.rows[0];
    if (!found) return <RecordMissing backHref={`/${config.kind}`} backLabel={`Back to ${config.title}`} />;
    return <RecordDetail module={config.module} row={found} />;
  }
  return <ApiPartyDetail config={config} id={id} parties={parties} />;
}

function ApiPartyDetail({ config, id, parties }: { config: Config; id: string; parties: Parties }) {
  const { can } = useSession();
  const entry = parties.rows.find((row) => row.id === id);

  if (parties.loading && !entry) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-line-soft" />
        <div className="h-40 w-full animate-pulse rounded-card bg-line-soft" />
      </main>
    );
  }
  if (!entry) return <RecordMissing backHref={`/${config.kind}`} backLabel={`Back to ${config.title}`} />;

  const fields: [string, string][] = [
    ["Code", entry.code],
    ["Name", entry.name],
    ["Contact person", entry.contactPerson ?? "—"],
    ["Phone", entry.phone ?? "—"],
    ["Email", entry.email ?? "—"],
    ["Address", entry.address ?? "—"],
    ["Terms", entry.terms ?? "—"],
    ["Last updated", new Date(entry.updatedAt).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })],
  ];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href={`/${config.kind}`} className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to {config.title}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{entry.name}</h1>
            <StatusBadge status={entry.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">{entry.code} · {config.singular}</p>
        </div>
        {can(config.writePermission) ? (
          <Link href={`/${config.kind}/${entry.id}/edit`} className="btn-primary">
            Edit {config.singular.toLowerCase()}
          </Link>
        ) : null}
      </header>

      <section className="card p-5" aria-label={`${config.singular} details`}>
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
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Create / edit                                                      */
/* ------------------------------------------------------------------ */

function PartyForm({ config, id }: { config: Config; id?: string }) {
  const parties = useParties(config.kind);
  const { can } = useSession();
  if (!can(config.writePermission)) {
    return <NoPermission permission={config.writePermission} backHref={`/${config.kind}`} backLabel={config.title} />;
  }
  if (!parties.apiMode) {
    const initial = id ? config.module.rows.find((entry) => entry.id === id) : undefined;
    return <RecordForm module={config.module} initial={initial} />;
  }
  const initial = id ? parties.rows.find((entry) => entry.id === id) : undefined;
  if (id && parties.loading && !initial) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-line-soft" />
        <div className="h-72 w-full animate-pulse rounded-card bg-line-soft" />
      </main>
    );
  }
  if (id && !initial) return <RecordMissing backHref={`/${config.kind}`} backLabel={`Back to ${config.title}`} />;
  return <PartyFormFields key={initial?.id ?? "new"} config={config} parties={parties} initial={initial} />;
}

function PartyFormFields({ config, parties, initial }: { config: Config; parties: Parties; initial?: ApiParty }) {
  const router = useRouter();
  const { toast } = useToast();
  const [values, setValues] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    contactPerson: initial?.contactPerson ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    address: initial?.address ?? "",
    terms: initial?.terms ?? TERMS[1],
    status: initial?.status ?? "Active",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof values, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
    setFormError(undefined);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!parties.token) return;
    const next: Record<string, string> = {};
    if (!initial && values.code.trim().length < 2) next.code = "Code must be at least 2 characters.";
    if (values.name.trim().length < 2) next.name = "Name must be at least 2 characters.";
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) next.email = "Enter a valid email address.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const payload = {
      name: values.name.trim(),
      contactPerson: values.contactPerson.trim() || undefined,
      phone: values.phone.trim() || undefined,
      email: values.email.trim() || undefined,
      address: values.address.trim() || undefined,
      terms: values.terms || undefined,
      status: values.status,
    };

    setSaving(true);
    try {
      if (initial) {
        if (config.kind === "suppliers") await catalogApi.updateSupplier(parties.token, initial.id, payload);
        else await catalogApi.updateCustomer(parties.token, initial.id, payload);
        toast({ title: `${values.name} updated`, description: "Saved to the Northstar API." });
      } else {
        const input = { ...payload, code: values.code.trim() };
        if (config.kind === "suppliers") await catalogApi.createSupplier(parties.token, input);
        else await catalogApi.createCustomer(parties.token, input);
        toast({ title: `${values.name} created`, description: "Saved to the Northstar API." });
      }
      parties.reload();
      router.push(`/${config.kind}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setErrors({ code: cause.message });
      else setFormError(cause instanceof ApiError ? cause.message : "Could not save the record.");
      setSaving(false);
    }
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href={`/${config.kind}`} className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to {config.title}
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">
          {initial ? `Edit ${config.singular.toLowerCase()}` : `New ${config.singular.toLowerCase()}`}
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {initial ? `Editing ${initial.code}.` : "Create a master record."} Saved to the Northstar API.
        </p>
      </header>

      <form onSubmit={submit} noValidate className="card p-5">
        {formError ? (
          <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
            {formError}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" htmlFor="party-code" required={!initial} error={errors.code} hint={initial ? "The code cannot be changed." : undefined}>
            <Input id="party-code" value={values.code} disabled={Boolean(initial)} onChange={(event) => set("code", event.target.value.toUpperCase())} />
          </Field>
          <Field label="Name" htmlFor="party-name" required error={errors.name}>
            <Input id="party-name" value={values.name} onChange={(event) => set("name", event.target.value)} />
          </Field>
          <Field label="Contact person" htmlFor="party-contact">
            <Input id="party-contact" value={values.contactPerson} onChange={(event) => set("contactPerson", event.target.value)} />
          </Field>
          <Field label="Phone" htmlFor="party-phone">
            <Input id="party-phone" value={values.phone} onChange={(event) => set("phone", event.target.value)} />
          </Field>
          <Field label="Email" htmlFor="party-email" error={errors.email}>
            <Input id="party-email" type="email" value={values.email} onChange={(event) => set("email", event.target.value)} />
          </Field>
          <Field label="Terms" htmlFor="party-terms">
            <Select id="party-terms" value={values.terms} onChange={(event) => set("terms", event.target.value)}>
              {TERMS.map((term) => (
                <option key={term} value={term}>{term}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="party-status">
            <Select id="party-status" value={values.status} onChange={(event) => set("status", event.target.value)}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </Field>
          <Field label="Address" htmlFor="party-address" className="sm:col-span-2">
            <Textarea id="party-address" value={values.address} onChange={(event) => set("address", event.target.value)} />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-4">
          <Link href={`/${config.kind}`} className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">Cancel</Link>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : initial ? `Save ${config.singular.toLowerCase()}` : `Create ${config.singular.toLowerCase()}`}</Button>
        </div>
      </form>
    </main>
  );
}
