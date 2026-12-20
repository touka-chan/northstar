"use client";

import { useMemo, useState } from "react";
import { ApiError } from "@/lib/api";
import { orgApi, type ApiOrgWarehouse } from "@/lib/org-api";
import { normalizeOrgCode, validateWarehouseForm, hasOrgErrors, type OrgFieldErrors, type OrgStatus } from "@/lib/org";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { LiveApiBadge, ModulePage, OrgActionError, OrgState, WAREHOUSES_MODULE } from "./org-ui";
import { useOrg, type Org } from "./use-org";

export function WarehousesPage() {
  const org = useOrg();
  if (!org.apiMode) return <ModulePage module={WAREHOUSES_MODULE} />;
  return <ApiWarehouses org={org} />;
}

function ApiWarehouses({ org }: { org: Org }) {
  const { can } = useSession();
  const { toast } = useToast();
  const canManage = can("warehouse.manage");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ApiOrgWarehouse | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [branchId, setBranchId] = useState("");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<OrgStatus>("Active");
  const [formError, setFormError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<OrgFieldErrors>({});
  const [saving, setSaving] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<ApiOrgWarehouse | null>(null);
  const [actionError, setActionError] = useState<string>();

  const branchById = useMemo(() => new Map(org.branches.map((entry) => [entry.id, entry])), [org.branches]);
  const branchLabelFor = (id: string) => {
    const branch = branchById.get(id);
    return branch ? `${branch.name} (${branch.code})` : id;
  };

  const resetForm = () => {
    setCode("");
    setName("");
    setBranchId(org.branches.find((entry) => entry.status === "Active")?.id ?? org.branches[0]?.id ?? "");
    setAddress("");
    setStatus("Active");
    setFormError(undefined);
    setFieldErrors({});
  };

  const openCreate = () => {
    setEditing(null);
    resetForm();
    setDialogOpen(true);
  };

  const openEdit = (warehouse: ApiOrgWarehouse) => {
    setEditing(warehouse);
    setCode(warehouse.code);
    setName(warehouse.name);
    setBranchId(warehouse.branchId);
    setAddress(warehouse.address ?? "");
    setFormError(undefined);
    setFieldErrors({});
    setDialogOpen(true);
  };

  async function submit() {
    if (!org.token) return;
    const selectedBranch = branchById.get(branchId);
    const errors = validateWarehouseForm({
      code: editing ? editing.code : code,
      name,
      address,
      branchId,
      status: editing ? editing.status : status,
      branchStatus: selectedBranch?.status,
    });
    setFieldErrors(errors);
    if (hasOrgErrors(errors)) return;

    setSaving(true);
    setFormError(undefined);
    try {
      if (editing) {
        await orgApi.updateWarehouse(org.token, editing.id, { name: name.trim(), address: address.trim() });
        toast({ title: `Warehouse ${editing.code} updated`, description: "Saved to the Northstar API." });
      } else {
        await orgApi.createWarehouse(org.token, {
          code: normalizeOrgCode(code),
          name: name.trim(),
          branchId,
          address: address.trim() || undefined,
          status,
        });
        toast({ title: "Warehouse created", description: "Saved to the Northstar API." });
      }
      setDialogOpen(false);
      org.refreshAll();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? `[${cause.status}] ${cause.message}` : "Could not save the warehouse.");
    } finally {
      setSaving(false);
    }
  }

  async function runStatusChange() {
    if (!org.token || !confirmTarget) return;
    const next: OrgStatus = confirmTarget.status === "Active" ? "Inactive" : "Active";
    setActionError(undefined);
    try {
      await orgApi.updateWarehouse(org.token, confirmTarget.id, { status: next });
      toast({
        title: `Warehouse ${confirmTarget.code} ${next === "Active" ? "reactivated" : "deactivated"}`,
        description: "Saved to the Northstar API.",
      });
      org.refreshAll();
    } catch (cause) {
      const message = cause instanceof ApiError ? `[${cause.status}] ${cause.message}` : "Could not change the warehouse status.";
      setActionError(message);
      toast({ title: "Could not change warehouse status", description: message, tone: "error" });
    }
  }

  const activeCount = org.warehouses.filter((entry) => entry.status === "Active").length;
  const branchCount = new Set(org.warehouses.map((entry) => entry.branchId)).size;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Organization</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Warehouses
            <LiveApiBadge />
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">Warehouse locations grouped by branch.</p>
        </div>
        {canManage ? (
          <Button onClick={openCreate}>
            <IconPlus className="size-3.5" />
            New warehouse
          </Button>
        ) : null}
      </header>

      <OrgState org={org} />
      <OrgActionError message={actionError} />

      {!org.loading && !org.error ? (
        <>
          <section aria-label="Warehouses summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Warehouses", value: String(org.warehouses.length), hint: "In this company" },
              { label: "Active", value: String(activeCount), hint: "Accepting transactions" },
              { label: "Inactive", value: String(org.warehouses.length - activeCount), hint: "Hidden from new records" },
              { label: "Branches covered", value: String(branchCount), hint: "With at least one warehouse" },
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
              <table className="w-full min-w-[760px] border-collapse">
                <caption className="sr-only">Company warehouses</caption>
                <thead>
                  <tr>
                    {["Code", "Warehouse", "Branch", "Address", "Status", ...(canManage ? ["Actions"] : [])].map((label) => (
                      <th
                        key={label}
                        scope="col"
                        className="border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {org.warehouses.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 6 : 5} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No warehouses yet.
                      </td>
                    </tr>
                  ) : (
                    org.warehouses.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-bold">{entry.code}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.name}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-medium text-ink-3">{branchLabelFor(entry.branchId)}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-medium text-ink-3">{entry.address ?? "—"}</td>
                        <td className="border-b border-line-soft px-3 py-2.5">
                          <StatusBadge status={entry.status} size="sm" />
                        </td>
                        {canManage ? (
                          <td className="border-b border-line-soft px-3 py-2.5">
                            <span className="flex items-center gap-1.5">
                              <Button variant="secondary" size="sm" onClick={() => openEdit(entry)}>
                                Edit
                              </Button>
                              <Button
                                variant={entry.status === "Active" ? "danger" : "secondary"}
                                size="sm"
                                onClick={() => {
                                  setActionError(undefined);
                                  setConfirmTarget(entry);
                                }}
                              >
                                {entry.status === "Active" ? "Deactivate" : "Reactivate"}
                              </Button>
                            </span>
                          </td>
                        ) : null}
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
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? `Edit warehouse ${editing.code}` : "New warehouse"}
        description="Warehouse details. The code and branch cannot be changed after creation."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create warehouse"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {formError ? (
            <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
              {formError}
            </p>
          ) : null}
          <Field
            label="Code"
            htmlFor="warehouse-code"
            required={!editing}
            error={fieldErrors.code}
            hint={editing ? "Cannot be changed after creation." : "2-10 letters, digits or hyphens. Stored uppercase."}
          >
            <Input
              id="warehouse-code"
              value={code}
              disabled={Boolean(editing)}
              onChange={(event) => {
                setCode(event.target.value);
                setFieldErrors((current) => ({ ...current, code: undefined }));
              }}
              placeholder="e.g. CEB-MAIN"
              className="uppercase"
            />
          </Field>
          <Field label="Branch" htmlFor="warehouse-branch" required error={fieldErrors.branchId} hint={editing ? "Cannot be changed after creation." : undefined}>
            <Select
              id="warehouse-branch"
              value={branchId}
              disabled={Boolean(editing)}
              onChange={(event) => {
                setBranchId(event.target.value);
                setFieldErrors((current) => ({ ...current, branchId: undefined }));
              }}
            >
              <option value="">Select a branch</option>
              {org.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                  {branch.status !== "Active" ? " (inactive)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name" htmlFor="warehouse-name" required error={fieldErrors.name}>
            <Input
              id="warehouse-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setFieldErrors((current) => ({ ...current, name: undefined }));
              }}
              placeholder="e.g. Cebu Main Warehouse"
            />
          </Field>
          <Field label="Address" htmlFor="warehouse-address" error={fieldErrors.address} hint="Optional, up to 300 characters.">
            <Input
              id="warehouse-address"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                setFieldErrors((current) => ({ ...current, address: undefined }));
              }}
              placeholder="e.g. Osmeña Blvd, Cebu City"
            />
          </Field>
          {!editing ? (
            <Field label="Status" htmlFor="warehouse-status" error={fieldErrors.status}>
              <Select id="warehouse-status" value={status} onChange={(event) => setStatus(event.target.value as OrgStatus)}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Select>
            </Field>
          ) : null}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => void runStatusChange()}
        title={confirmTarget?.status === "Active" ? `Deactivate warehouse ${confirmTarget.code}?` : `Reactivate warehouse ${confirmTarget?.code}?`}
        description={
          confirmTarget?.status === "Active"
            ? "The warehouse will stop accepting new transactions. Warehouses with stock or open documents cannot be deactivated — the API will explain why."
            : "The warehouse becomes active again and can accept new transactions."
        }
        confirmLabel={confirmTarget?.status === "Active" ? "Deactivate" : "Reactivate"}
        tone={confirmTarget?.status === "Active" ? "danger" : "primary"}
      />
    </main>
  );
}
