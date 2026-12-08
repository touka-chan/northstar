"use client";

import { useState, type FormEvent } from "react";
import {
  PERSONAS,
  ROLES,
  ROLE_PERMISSIONS,
  type Permission,
  type Persona,
  type Role,
} from "@/lib/access";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/session-provider";
import { IconCheck, IconPlus, IconX } from "@/components/ui/icons";
import { ApiUsersRoles } from "./users-roles-api";

const ALL_PERMISSIONS = Array.from(new Set(Object.values(ROLE_PERMISSIONS).flat())) as Permission[];
const VIEW_PERMISSIONS = ALL_PERMISSIONS.filter((permission) => permission.endsWith(".read"));
const ACT_PERMISSIONS = ALL_PERMISSIONS.filter((permission) => !permission.endsWith(".read"));

function permissionLabel(permission: Permission): string {
  return permission
    .split(".")
    .map((part) => part.replace(/_/g, " "))
    .join(" · ");
}

function PermissionList({ role, permissions }: { role: Role; permissions: Permission[] }) {
  const granted = ROLE_PERMISSIONS[role];
  return (
    <ul className="flex flex-col">
      {permissions.map((permission) => {
        const allowed = granted.includes(permission);
        return (
          <li key={permission} className="flex items-center justify-between gap-3 border-b border-line-soft py-2 last:border-b-0">
            <span className="min-w-0">
              <span className="block truncate font-mono text-[11.5px] font-semibold text-ink-2">{permission}</span>
              <span className="block text-[10.5px] font-medium capitalize text-ink-4">{permissionLabel(permission)}</span>
            </span>
            <span
              className={cn(
                "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[10.5px] font-bold",
                allowed ? "bg-success-soft text-success" : "bg-line-soft text-ink-4"
              )}
            >
              {allowed ? <IconCheck className="size-2.5" /> : <IconX className="size-2.5" />}
              {allowed ? "Allowed" : "Denied"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function UsersRolesPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiUsersRoles token={token} />;
  return <DemoUsersRoles />;
}

function DemoUsersRoles() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<Persona[]>(() => ROLES.map((role) => PERSONAS[role]));
  const [matrixRole, setMatrixRole] = useState<Role>("Purchasing Officer");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("Sales Staff");
  const [error, setError] = useState<string>();

  const adminCount = accounts.filter((account) => ROLE_PERMISSIONS[account.role].includes("user.manage")).length;

  function sendInvite() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (accounts.some((account) => account.email.toLowerCase() === email.trim().toLowerCase())) {
      setError("An account with this email already exists.");
      return;
    }
    const local = email.trim().split("@")[0];
    const name = local
      .split(/[._-]+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    setAccounts((current) => [
      ...current,
      {
        role: inviteRole,
        name,
        initials: name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
        title: "Invited user",
        email: email.trim(),
      },
    ]);
    setInviteOpen(false);
    setEmail("");
    setError(undefined);
    toast({ title: "Invitation queued", description: `${name} was invited as ${inviteRole}. Demo only.` });
  }

  function invite(event: FormEvent) {
    event.preventDefault();
    sendInvite();
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Administration</p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight">Users &amp; Roles</h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Accounts and the permissions each role carries. The API enforces these; the UI only reflects them.
          </p>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <IconPlus className="size-3.5" />
          Invite user
        </Button>
      </header>

      <section aria-label="Access summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Accounts", value: String(accounts.length), hint: "One per employee login" },
          { label: "Roles", value: String(ROLES.length), hint: "Assignable permission sets" },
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
              badge: accounts.length,
              content: (
                <div className="no-scrollbar overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse">
                    <caption className="sr-only">User accounts with their role and permission count</caption>
                    <thead>
                      <tr>
                        {["User", "Email", "Role", "Permissions", "Status"].map((label, index) => (
                          <th
                            key={label}
                            scope="col"
                            className={cn(
                              "border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                              index === 3 && "text-right"
                            )}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {accounts.map((account) => (
                        <tr key={account.email}>
                          <td className="border-b border-line-soft px-3 py-2.5">
                            <span className="flex items-center gap-2">
                              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-extrabold text-primary">
                                {account.initials}
                              </span>
                              <span className="text-[12.5px] font-bold">{account.name}</span>
                            </span>
                          </td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-3">{account.email}</td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-bold">{account.role}</td>
                          <td className="border-b border-line-soft px-3 py-2.5 text-right text-[12px] font-extrabold">{ROLE_PERMISSIONS[account.role].length}</td>
                          <td className="border-b border-line-soft px-3 py-2.5">
                            <StatusBadge status={account.title === "Invited user" ? "Pending" : "Active"} size="sm" />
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
                    {ROLES.map((role) => (
                      <button
                        key={role}
                        type="button"
                        aria-pressed={matrixRole === role}
                        onClick={() => setMatrixRole(role)}
                        className={cn(
                          "h-8 rounded-lg px-2.5 text-[11px] font-bold transition-colors",
                          matrixRole === role
                            ? "bg-primary text-on-primary"
                            : "border border-line bg-card text-ink-2 hover:bg-line-soft"
                        )}
                      >
                        {role}
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12.5px] font-extrabold">{matrixRole}</p>
                    <p className="text-[11.5px] font-medium text-ink-3">
                      {ROLE_PERMISSIONS[matrixRole].length} of {ALL_PERMISSIONS.length} permissions
                    </p>
                  </div>
                  <div className="mt-2 grid gap-x-8 md:grid-cols-2">
                    <div>
                      <h3 className="mt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">View</h3>
                      <PermissionList role={matrixRole} permissions={VIEW_PERMISSIONS} />
                    </div>
                    <div>
                      <h3 className="mt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Act</h3>
                      <PermissionList role={matrixRole} permissions={ACT_PERMISSIONS} />
                    </div>
                  </div>
                </div>
              ),
            },
          ]}
        />
      </section>

      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite user"
        description="In production this sends an email invitation and creates the account after acceptance."
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button onClick={sendInvite}>Send invitation</Button>
          </>
        }
      >
        <form onSubmit={invite} noValidate className="flex flex-col gap-4">
          <Field label="Work email" htmlFor="invite-email" required error={error}>
            <Input
              id="invite-email"
              type="email"
              value={email}
              placeholder="name@northstar.ph"
              onChange={(event) => {
                setEmail(event.target.value);
                setError(undefined);
              }}
            />
          </Field>
          <Field label="Role" htmlFor="invite-role">
            <Select id="invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as Role)}>
              {ROLES.map((role) => (
                <option key={role} value={role}>{role}</option>
              ))}
            </Select>
          </Field>
        </form>
      </Dialog>
    </main>
  );
}
