"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { ApiError } from "@/lib/api";
import { hrApi, type ApiBranch, type ApiRoleSummary, type CreatedEmployee } from "@/lib/hr-api";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { RecordDetail } from "@/components/module/record-detail";
import { RecordMissing } from "@/components/module/record-missing";
import { RecordForm } from "@/components/module/record-form";
import { NoPermission } from "@/components/module/no-permission";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft, IconPlus, IconSearch } from "@/components/ui/icons";
import { useEmployees, type Employees } from "./use-employees";

const EMPLOYEES_MODULE = MODULE_BY_PATH.get("employees")!;
const DEPARTMENTS = ["Purchasing", "Warehouse", "Finance", "Sales", "IT", "HR"];

export function EmployeesPage() {
  const employees = useEmployees();
  if (!employees.apiMode) return <ModulePage module={EMPLOYEES_MODULE} />;
  return <ApiEmployees employees={employees} />;
}

function ApiEmployees({ employees }: { employees: Employees }) {
  const { can } = useSession();
  const [query, setQuery] = useState("");
  const [branch, setBranch] = useState("");
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState("");

  const branchCodes = useMemo(
    () => Array.from(new Set(employees.rows.map((entry) => entry.branch.code))).sort(),
    [employees.rows]
  );

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return employees.rows.filter(
      (entry) =>
        (!branch || entry.branch.code === branch) &&
        (!department || entry.department === department) &&
        (!status || entry.status === status) &&
        (!needle || `${entry.employeeNo} ${entry.name} ${entry.position ?? ""}`.toLowerCase().includes(needle))
    );
  }, [employees.rows, query, branch, department, status]);

  const active = employees.rows.filter((entry) => entry.status === "Active").length;
  const departments = new Set(employees.rows.map((entry) => entry.department).filter(Boolean)).size;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Master data</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
            Employees
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
              Live API
            </span>
          </h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            Employee profiles, branch assignment and the role of their login account.
          </p>
        </div>
        {can("employee.manage") ? (
          <Link href="/employees/new" className="btn-primary">
            <IconPlus className="size-3.5" />
            New employee
          </Link>
        ) : null}
      </header>

      {employees.loading ? (
        <SkeletonTable />
      ) : employees.error ? (
        <section className="card p-8 text-center">
          <p className="text-[13px] font-semibold text-danger">{employees.error}</p>
          <Button variant="secondary" className="mt-3" onClick={employees.reload}>Try again</Button>
        </section>
      ) : (
        <>
          <section aria-label="Employees summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Employees", value: String(employees.rows.length), hint: "Across all branches" },
              { label: "Active", value: String(active), hint: "Currently employed" },
              { label: "Departments", value: String(departments), hint: "Represented" },
              { label: "Branches", value: String(branchCodes.length), hint: "With assigned staff" },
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
                  placeholder="Search name or employee no."
                  aria-label="Search employees"
                  className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-60"
                />
              </div>
              <span className="w-32">
                <Select value={branch} onChange={(event) => setBranch(event.target.value)} aria-label="Filter by branch" className="h-9 text-[12px]">
                  <option value="">All branches</option>
                  {branchCodes.map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </Select>
              </span>
              <span className="w-36">
                <Select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Filter by department" className="h-9 text-[12px]">
                  <option value="">All departments</option>
                  {DEPARTMENTS.map((entry) => (
                    <option key={entry} value={entry}>{entry}</option>
                  ))}
                </Select>
              </span>
              <span className="w-32">
                <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className="h-9 text-[12px]">
                  <option value="">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </Select>
              </span>
              <p className="ml-auto text-[11.5px] font-medium text-ink-3">
                <b className="text-ink-2">{rows.length}</b> of {employees.rows.length}
              </p>
            </div>

            <div className="no-scrollbar overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse">
                <caption className="sr-only">Employees from the Northstar API</caption>
                <thead>
                  <tr>
                    {["Employee No.", "Name", "Department", "Position", "Role", "Branch", "Status"].map((label) => (
                      <th key={label} scope="col" className="border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-[13px] font-medium text-ink-3">
                        No employees match the current filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((entry) => (
                      <tr key={entry.id} className="transition-colors hover:bg-line-soft/50">
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5">
                          <Link href={`/employees/${entry.id}`} className="text-[12px] font-bold hover:text-primary">
                            {entry.employeeNo}
                          </Link>
                        </td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[12.5px] font-semibold">{entry.name}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{entry.department ?? "—"}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-semibold text-ink-2">{entry.position ?? "—"}</td>
                        <td className="border-b border-line-soft px-3 py-2.5 text-[11.5px] font-bold">{entry.account?.role ?? "—"}</td>
                        <td className="whitespace-nowrap border-b border-line-soft px-3 py-2.5 text-[11px] font-bold text-ink-2">{entry.branch.code}</td>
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

export function EmployeeDetailRoute({ id }: { id: string }) {
  const employees = useEmployees();
  if (!employees.apiMode) {
    const found = EMPLOYEES_MODULE.rows.find((entry) => entry.id === id) ?? EMPLOYEES_MODULE.rows[0];
    if (!found) return <RecordMissing backHref="/employees" backLabel="Back to Employees" />;
    return <RecordDetail module={EMPLOYEES_MODULE} row={found} />;
  }
  return <ApiEmployeeDetail id={id} employees={employees} />;
}

function ApiEmployeeDetail({ id, employees }: { id: string; employees: Employees }) {
  const { can } = useSession();
  const entry = employees.rows.find((row) => row.id === id);

  if (employees.loading && !entry) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-line-soft" />
        <div className="h-40 w-full animate-pulse rounded-card bg-line-soft" />
      </main>
    );
  }
  if (!entry) return <RecordMissing backHref="/employees" backLabel="Back to Employees" />;

  const fields: [string, string][] = [
    ["Employee No.", entry.employeeNo],
    ["Name", entry.name],
    ["Department", entry.department ?? "—"],
    ["Position", entry.position ?? "—"],
    ["Branch", `${entry.branch.code} · ${entry.branch.name}`],
    ["Hire date", entry.hireDate ? new Date(entry.hireDate).toLocaleDateString("en-PH", { dateStyle: "medium" }) : "—"],
    ["Login account", entry.account?.email ?? "No linked account"],
    ["System role", entry.account?.role ?? "—"],
  ];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/employees" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink">
            <IconArrowLeft className="size-3.5" />
            Back to Employees
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{entry.name}</h1>
            <StatusBadge status={entry.status} />
          </div>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {entry.employeeNo} · {entry.position ?? "Employee"} · {entry.branch.code}
          </p>
        </div>
        {can("employee.manage") ? (
          <Link href={`/employees/${entry.id}/edit`} className="btn-primary">
            Edit employee
          </Link>
        ) : null}
      </header>

      <section className="card p-5" aria-label="Employee details">
        <h2 className="text-[16px] font-extrabold tracking-tight">Details</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-3 border-b border-line-soft py-2.5">
              <dt className="text-[12px] font-semibold text-ink-3">{label}</dt>
              <dd className="max-w-[62%] text-right text-[12.5px] font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 rounded-lg bg-app/70 p-2.5 text-[11px] font-medium leading-relaxed text-ink-3">
          Employee records are separate from login accounts; roles are assigned to the linked account (FR-HR-002).
        </p>
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Create / edit                                                      */
/* ------------------------------------------------------------------ */

export function EmployeeFormRoute({ id }: { id?: string }) {
  const employees = useEmployees();
  const { can } = useSession();
  if (!can("employee.manage")) {
    return <NoPermission permission="employee.manage" backHref="/employees" backLabel="Employees" />;
  }
  if (!employees.apiMode) {
    const initial = id ? EMPLOYEES_MODULE.rows.find((entry) => entry.id === id) : undefined;
    return <RecordForm module={EMPLOYEES_MODULE} initial={initial} />;
  }
  const initial = id ? employees.rows.find((entry) => entry.id === id) : undefined;
  if (id && employees.loading && !initial) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-line-soft" />
        <div className="h-72 w-full animate-pulse rounded-card bg-line-soft" />
      </main>
    );
  }
  if (id && !initial) return <RecordMissing backHref="/employees" backLabel="Back to Employees" />;
  return <EmployeeFormFields key={initial?.id ?? "new"} employees={employees} initial={initial} />;
}

function EmployeeFormFields({ employees, initial }: { employees: Employees; initial?: CreatedEmployee }) {
  const router = useRouter();
  const { can } = useSession();
  const { toast } = useToast();
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [roles, setRoles] = useState<ApiRoleSummary[]>([]);
  const [created, setCreated] = useState<CreatedEmployee | null>(null);
  const [values, setValues] = useState({
    employeeNo: initial?.employeeNo ?? "",
    firstName: initial?.firstName ?? "",
    lastName: initial?.lastName ?? "",
    department: initial?.department ?? "Purchasing",
    position: initial?.position ?? "",
    branchId: initial?.branch.id ?? "",
    status: initial?.status ?? "Active",
    hireDate: initial?.hireDate ? initial.hireDate.slice(0, 10) : "",
    email: "",
    roleId: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const mayManageUsers = can("user.manage");

  useEffect(() => {
    if (!employees.token) return;
    let cancelled = false;
    hrApi.branches(employees.token).then((data) => { if (!cancelled) setBranches(data); }).catch(() => undefined);
    if (mayManageUsers && !initial) {
      hrApi.roles(employees.token).then((data) => { if (!cancelled) setRoles(data); }).catch(() => undefined);
    }
    return () => { cancelled = true; };
  }, [employees.token, mayManageUsers, initial]);

  const set = (key: keyof typeof values, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
    setFormError(undefined);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!employees.token) return;

    const next: Record<string, string> = {};
    if (!initial && values.employeeNo.trim().length < 2) next.employeeNo = "Employee number is required.";
    if (!values.firstName.trim()) next.firstName = "First name is required.";
    if (!values.lastName.trim()) next.lastName = "Last name is required.";
    if (!values.branchId) next.branchId = "Choose a branch.";
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) next.email = "Enter a valid email address.";
    if (values.email && !values.roleId) next.roleId = "Choose a role for the login account.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const payload = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      branchId: values.branchId,
      department: values.department || undefined,
      position: values.position.trim() || undefined,
      status: values.status,
      hireDate: values.hireDate || undefined,
    };

    setSaving(true);
    try {
      if (initial) {
        await hrApi.updateEmployee(employees.token, initial.id, payload);
        toast({ title: `${values.firstName} updated`, description: "Saved to the Northstar API." });
        employees.reload();
        router.push("/employees");
      } else {
        const result = await hrApi.createEmployee(employees.token, {
          ...payload,
          employeeNo: values.employeeNo.trim(),
          email: values.email.trim() || undefined,
          roleId: values.roleId || undefined,
        });
        employees.reload();
        if (result.accountCreated) {
          setCreated(result);
        } else {
          toast({ title: `${values.firstName} created`, description: "Saved to the Northstar API." });
          router.push("/employees");
        }
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setErrors({ employeeNo: cause.message });
      else setFormError(cause instanceof ApiError ? cause.message : "Could not save the employee.");
      setSaving(false);
    }
  }

  if (created?.accountCreated) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <header>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Employee created</h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">
            {created.name} was added and a login account was created.
          </p>
        </header>
        <section className="card p-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Temporary password</p>
          <p className="mt-1 rounded-xl border border-line bg-app/60 px-3 py-2.5 font-mono text-[14px] font-bold tracking-wide">
            {created.accountCreated.temporaryPassword}
          </p>
          <p className="mt-2 text-[11.5px] font-medium text-ink-3">
            For <b className="text-ink-2">{created.accountCreated.email}</b>. Share it securely; the user
            should change it after signing in. The API does not send email yet.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => router.push("/employees")}>Back to Employees</Button>
            <Button variant="secondary" onClick={() => router.push(`/employees/${created.id}/edit`)}>Edit employee</Button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link href="/employees" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 hover:text-ink">
          <IconArrowLeft className="size-3.5" />
          Back to Employees
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight">
          {initial ? "Edit employee" : "New employee"}
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {initial ? `Editing ${initial.employeeNo}.` : "Create the employee record and, optionally, its login account."}
        </p>
      </header>

      <form onSubmit={submit} noValidate className="card p-5">
        {formError ? (
          <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
            {formError}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Employee number" htmlFor="emp-no" required={!initial} error={errors.employeeNo} hint={initial ? "Cannot be changed." : undefined}>
            <Input id="emp-no" value={values.employeeNo} disabled={Boolean(initial)} onChange={(event) => set("employeeNo", event.target.value.toUpperCase())} />
          </Field>
          <Field label="Branch" htmlFor="emp-branch" required error={errors.branchId}>
            <Select id="emp-branch" value={values.branchId} onChange={(event) => set("branchId", event.target.value)}>
              <option value="">Select a branch…</option>
              {branches.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.code} · {entry.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="First name" htmlFor="emp-first" required error={errors.firstName}>
            <Input id="emp-first" value={values.firstName} onChange={(event) => set("firstName", event.target.value)} />
          </Field>
          <Field label="Last name" htmlFor="emp-last" required error={errors.lastName}>
            <Input id="emp-last" value={values.lastName} onChange={(event) => set("lastName", event.target.value)} />
          </Field>
          <Field label="Department" htmlFor="emp-dept">
            <Select id="emp-dept" value={values.department} onChange={(event) => set("department", event.target.value)}>
              {DEPARTMENTS.map((entry) => (
                <option key={entry} value={entry}>{entry}</option>
              ))}
            </Select>
          </Field>
          <Field label="Position" htmlFor="emp-position">
            <Input id="emp-position" value={values.position} onChange={(event) => set("position", event.target.value)} />
          </Field>
          <Field label="Employment status" htmlFor="emp-status">
            <Select id="emp-status" value={values.status} onChange={(event) => set("status", event.target.value)}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </Field>
          <Field label="Hire date" htmlFor="emp-hire">
            <Input id="emp-hire" type="date" value={values.hireDate} onChange={(event) => set("hireDate", event.target.value)} />
          </Field>

          {!initial && mayManageUsers ? (
            <>
              <div className="sm:col-span-2 border-t border-line-soft pt-4">
                <p className="text-[12.5px] font-extrabold">Login account (optional)</p>
                <p className="mt-0.5 text-[11px] font-medium text-ink-3">
                  Leave the email empty to create the employee record only. A role is required for an account.
                </p>
              </div>
              <Field label="Work email" htmlFor="emp-email" error={errors.email}>
                <Input id="emp-email" type="email" value={values.email} onChange={(event) => set("email", event.target.value)} placeholder="name@northstar.ph" />
              </Field>
              <Field label="System role" htmlFor="emp-role" error={errors.roleId}>
                <Select id="emp-role" value={values.roleId} onChange={(event) => set("roleId", event.target.value)}>
                  <option value="">Select a role…</option>
                  {roles.map((entry) => (
                    <option key={entry.id} value={entry.id}>{entry.name}</option>
                  ))}
                </Select>
              </Field>
            </>
          ) : null}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-4">
          <Link href="/employees" className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">Cancel</Link>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : initial ? "Save employee" : "Create employee"}</Button>
        </div>
      </form>
    </main>
  );
}
