"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/api";
import { adminApi, type AdminRole, type AdminUser } from "@/lib/admin-api";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { IconCheck, IconX } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function ApiUsersRoles({ token }: { token: string }) {
  const { apiUser } = useSession();
  const { toast } = useToast();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [matrixRole, setMatrixRole] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    Promise.all([adminApi.users(token), adminApi.roles(token)])
      .then(([userList, roleList]) => {
        if (cancelled) return;
        setUsers(userList);
        setRoles(roleList);
        setMatrixRole((current) => current || roleList[0]?.name || "");
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load users and roles.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  const allPermissions = useMemo(
    () => Array.from(new Set(roles.flatMap((role) => role.permissions))).sort(),
    [roles]
  );
  const viewPermissions = allPermissions.filter((permission) => permission.endsWith(".read"));
  const actPermissions = allPermissions.filter((permission) => !permission.endsWith(".read"));
  const matrix = roles.find((role) => role.name === matrixRole);
  const adminCount = roles.filter((role) => role.permissions.includes("user.manage")).reduce((sum, role) => sum + role.users, 0);

  if (loading) return <SkeletonTable />;
  if (error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Users &amp; Roles</h1>
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((v) => v + 1)}>Try again</Button>
        </section>
      </main>
    );
  }

  async function saveRoles() {
    if (!editing) return;
    setSaving(true);
    setFormError(undefined);
    try {
      await adminApi.setRoles(token, editing.id, selectedRoles);
      toast({ title: `Roles updated for ${editing.name ?? editing.email}`, description: "Saved to the Northstar API." });
      setEditing(null);
      setVersion((v) => v + 1);
    } catch (cause) {
      setFormError(cause instanceof ApiError ? cause.message : "Could not update the roles.");
    } finally {
      setSaving(false);
    }
  }

  const permissionRows = (list: string[]) => (
    <ul className="flex flex-col">
      {list.map((permission) => {
        const allowed = matrix?.permissions.includes(permission) ?? false;
        return (
          <li key={permission} className="flex items-center justify-between gap-3 border-b border-line-soft py-2 last:border-b-0">
            <span className="min-w-0 font-mono text-[11.5px] font-semibold text-ink-2">{permission}</span>
            <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[10.5px] font-bold", allowed ? "bg-success-soft text-success" : "bg-line-soft text-ink-4")}>
              {allowed ? <IconCheck className="size-2.5" /> : <IconX className="size-2.5" />}
              {allowed ? "Allowed" : "Denied"}
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Administration</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Users &amp; Roles
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">Live API</span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          Accounts and the permissions each role carries. Invitations will use the API once the invite endpoint lands.
        </p>
      </header>

      <section aria-label="Access summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Accounts", value: String(users.length), hint: "One per employee login" },
          { label: "Roles", value: String(roles.length), hint: "Assignable permission sets" },
          { label: "Administrators", value: String(adminCount), hint: "Hold user.manage" },
        ].map((stat) => (
          <article key={stat.label} className="card p-4">
            <p className="text-[12px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-1 text-[24px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            <p className="mt-1.5 text-[11px] font-medium text-ink-4">{stat.hint}</p>
          </article>
        ))}
      </section>

      <section className="card p-5">
        <Tabs
          tabs={[
            {
              id: "accounts",
              label: "Accounts",
              badge: users.length,
              content: (
                <div className="no-scrollbar overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse">
                    <caption className="sr-only">User accounts with roles and branch access</caption>
                    <thead>
                      <tr>
                        {["User", "Email", "Roles", "Branches", "Status", ""].map((label) => (
                          <th key={label} scope="col" className="border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3">{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((user) => (
                        <tr key={user.id}>
                          <td className="border-b border-line-soft px-3 py-2.5">
                            <span className="flex items-center gap-2">
                              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-extrabold text-primary">
                                {(user.name ?? user.email).split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                              </span>
                              <span className="text-[12.5px] font-bold">{user.name ?? "—"}</span>
                            </span>
                          </td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">{user.email}</td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-bold">{user.roles.map((role) => role.name).join(", ") || "No role"}</td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{user.branches.join(", ") || "—"}</td>
                          <td className="border-b border-line-soft px-3 py-2.5"><StatusBadge status={user.status} size="sm" /></td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-right">
                            {user.id === apiUser?.id ? (
                              <span className="text-[10.5px] font-medium text-ink-4">You</span>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setEditing(user);
                                  setSelectedRoles(user.roles.map((role) => role.id));
                                  setFormError(undefined);
                                }}
                              >
                                Change roles
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ),
            },
            {
              id: "matrix",
              label: "Permission matrix",
              content: (
                <div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Role">
                    {roles.map((role) => (
                      <button
                        key={role.id}
                        type="button"
                        aria-pressed={matrixRole === role.name}
                        onClick={() => setMatrixRole(role.name)}
                        className={cn(
                          "h-8 rounded-lg px-2.5 text-[11px] font-bold transition-colors",
                          matrixRole === role.name ? "bg-primary text-on-primary" : "border border-line bg-card text-ink-2 hover:bg-line-soft"
                        )}
                      >
                        {role.name}
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12.5px] font-extrabold">{matrixRole}</p>
                    <p className="text-[11.5px] font-medium text-ink-3">{matrix?.permissions.length ?? 0} of {allPermissions.length} permissions</p>
                  </div>
                  <div className="mt-2 grid gap-x-8 md:grid-cols-2">
                    <div>
                      <h3 className="mt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">View</h3>
                      {permissionRows(viewPermissions)}
                    </div>
                    <div>
                      <h3 className="mt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Act</h3>
                      {permissionRows(actPermissions)}
                    </div>
                  </div>
                </div>
              ),
            },
          ]}
        />
      </section>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={`Roles for ${editing?.name ?? editing?.email ?? ""}`}
        description="Permissions are the union of the selected roles. Changes apply to the user's next request."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => void saveRoles()} disabled={saving}>{saving ? "Saving…" : "Save roles"}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          {formError ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-[11.5px] font-semibold text-danger">{formError}</p> : null}
          {roles.map((role) => (
            <Checkbox
              key={role.id}
              label={`${role.name} (${role.permissions.length} permissions)`}
              checked={selectedRoles.includes(role.id)}
              onChange={(event) =>
                setSelectedRoles((current) =>
                  event.target.checked ? [...current, role.id] : current.filter((id) => id !== role.id)
                )
              }
            />
          ))}
        </div>
      </Dialog>
    </main>
  );
}
