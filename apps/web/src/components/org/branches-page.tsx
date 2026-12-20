"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api";
import { orgApi, type ApiOrgBranch } from "@/lib/org-api";
import { normalizeOrgCode, validateBranchForm, hasOrgErrors, type OrgFieldErrors, type OrgStatus } from "@/lib/org";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconPlus } from "@/components/ui/icons";
import { BRANCHES_MODULE, LiveApiBadge, ModulePage, OrgActionError, OrgState } from "./org-ui";
import { useOrg, type Org } from "./use-org";

export function BranchesPage() {
  const org = useOrg();
  if (!org.apiMode) return <ModulePage module={BRANCHES_MODULE} />;
  return <ApiBranches org={org} />;
}

function ApiBranches({ org }: { org: Org }) {
  const { can } = useSession();
  const { toast } = useToast();
  const canManage = can("branch.manage");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ApiOrgBranch | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<OrgStatus>("Active");
  const [formError, setFormError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<OrgFieldErrors>({});
  const [saving, setSaving] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<ApiOrgBranch | null>(null);
  const [actionError, setActionError] = useState<string>();

  const resetForm = () => {
    setCode("");
    setName("");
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

  const openEdit = (branch: ApiOrgBranch) => {
    setEditing(branch);
    setCode(branch.code);
    setName(branch.name);
    setAddress(branch.address ?? "");
    setFormError(undefined);
    setFieldErrors({});
    setDialogOpen(true);
  };

  async function submit() {
    if (!org.token) return;
    const errors = editing
      ? validateBranchForm({ code: editing.code, name, address })
      : validateBranchForm({ code, name, address });
    setFieldErrors(errors);
    if (hasOrgErrors(errors)) return;

    setSaving(true);
    setFormError(undefined);
    try {
      if (editing) {
        await orgApi.updateBranch(org.token, editing.id, { name: name.trim(), address: address.trim() });
        toast({ title: `Branch ${editing.code} updated`, description: "Saved to the Northstar API." });
      } else {
        await orgApi.createBranch(org.token, {
          code: normalizeOrgCode(code),
          name: name.trim(),
          address: address.trim() || undefined,
          status,
        });
        toast({ title: "Branch created", description: "Company-wide users were granted this branch automatically." });
      }
      setDialogOpen(false);
      org.refreshAll();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? `[${cause.status}] ${cause.message}` : "Could not save the branch.");
    } finally {
      setSaving(false);
    }
  }

  async function runStatusChange() {
    if (!org.token || !confirmTarget) return;
    const next: OrgStatus = confirmTarget.status === "Active" ? "Inactive" : "Active";
    setActionError(undefined);
    try {
      await orgApi.updateBranch(org.token, confirmTarget.id, { status: next });
      toast({
        title: `Branch ${confirmTarget.code} ${next === "Active" ? "reactivated" : "deactivated"}`,
        description: "Saved to the Northstar API.",
      });
      org.refreshAll();
    } catch (cause) {
      const message = cause instanceof ApiError ? `[${cause.status}] ${cause.message}` : "Could not change the branch status.";
      setActionError(message);
      toast({ title: "Could not change branch status", description: message, tone: "error" });
    }
  }

  const activeCount = org.branches.filter((entry) => entry.status === "Active").length;
  const warehouseCount = org.branches.reduce((sum, entry) => sum + entry.warehouses.length, 0);

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Organization</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Branches
            <LiveApiBadge />
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">Company branches and their operating status.</p>
        </div>
        {canManage ? (
          <Button onClick={openCreate}>
            <IconPlus className="size-3.5" />
            New branch
          </Button>
        ) : null}
      </header>

      <OrgState org={org} />
      <OrgActionError message={actionError} />

      {!org.loading && !org.error ? (
        <>
          <section aria-label="Branches summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Branches", value: String(org.branches.length), hint: "In this company" },
              { label: "Active", value: String(activeCount), hint: "Accepting transactions" },
              { label: "Inactive", value: String(org.branches.length - activeCount), hint: "Hidden from new records" },
              { label: "Active warehouses", value: String(warehouseCount), hint: "Across all branches" },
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
              <table className="w-full min-w-[720px] border-collapse">
                <caption className="sr-only">Company branches</caption>
                <thead>
                  <tr>
                    {["Code", "Branch", "Address", "Warehouses", "Status", ...(canManage ? ["Actions"] : [])].map((label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3 ${index === 3 ? "text-right" : ""}`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {org.branches.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 6 : 5} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No branches yet.
                      </td>
                    </tr>
                  ) : (
                    org.branches.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-bold">{entry.code}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.name}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12px] font-medium text-ink-3">{entry.address ?? "—"}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{entry.warehouses.length}</td>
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
        title={editing ? `Edit branch ${editing.code}` : "New branch"}
        description="Branch details for this company. The code cannot be changed after creation."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create branch"}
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
            htmlFor="branch-code"
            required={!editing}
            error={fieldErrors.code}
            hint={editing ? "Cannot be changed after creation." : "2-10 letters, digits or hyphens. Stored uppercase."}
          >
            <Input
              id="branch-code"
              value={code}
              disabled={Boolean(editing)}
              onChange={(event) => {
                setCode(event.target.value);
                setFieldErrors((current) => ({ ...current, code: undefined }));
              }}
              placeholder="e.g. CEB"
              className="uppercase"
            />
          </Field>
          <Field label="Name" htmlFor="branch-name" required error={fieldErrors.name}>
            <Input
              id="branch-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setFieldErrors((current) => ({ ...current, name: undefined }));
              }}
              placeholder="e.g. Cebu"
            />
          </Field>
          <Field label="Address" htmlFor="branch-address" error={fieldErrors.address} hint="Optional, up to 300 characters.">
            <Input
              id="branch-address"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                setFieldErrors((current) => ({ ...current, address: undefined }));
              }}
              placeholder="e.g. Osmeña Blvd, Cebu City"
            />
          </Field>
          {!editing ? (
            <Field label="Status" htmlFor="branch-status" error={fieldErrors.status}>
              <Select id="branch-status" value={status} onChange={(event) => setStatus(event.target.value as OrgStatus)}>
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
        title={confirmTarget?.status === "Active" ? `Deactivate branch ${confirmTarget.code}?` : `Reactivate branch ${confirmTarget?.code}?`}
        description={
          confirmTarget?.status === "Active"
            ? "The branch will stop accepting new transactions. It can still be reactivated later. Branches with active warehouses cannot be deactivated."
            : "The branch becomes active again. Users who were company-wide receive access to it automatically."
        }
        confirmLabel={confirmTarget?.status === "Active" ? "Deactivate" : "Reactivate"}
        tone={confirmTarget?.status === "Active" ? "danger" : "primary"}
      />
    </main>
  );
}
