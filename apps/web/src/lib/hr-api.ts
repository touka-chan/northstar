import { apiFetch } from "./api";

export interface ApiEmployee {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  name: string;
  department: string | null;
  position: string | null;
  status: string;
  hireDate: string | null;
  branch: { id: string; code: string; name: string };
  account: { id: string; email: string; role: string | null } | null;
}

export interface ApiEmployeeList {
  items: ApiEmployee[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiRoleSummary {
  id: string;
  name: string;
  users: number;
  permissions: string[];
}

export interface ApiBranch {
  id: string;
  code: string;
  name: string;
  warehouses: { id: string; code: string; name: string }[];
}

export interface EmployeeInput {
  employeeNo?: string;
  firstName: string;
  lastName: string;
  branchId: string;
  department?: string;
  position?: string;
  status?: string;
  hireDate?: string;
  email?: string;
  roleId?: string;
}

export interface CreatedEmployee extends ApiEmployee {
  accountCreated?: { email: string; temporaryPassword: string };
}

export const hrApi = {
  employees: (token: string) => apiFetch<ApiEmployeeList>("/employees?pageSize=100", { token }),
  employee: (token: string, id: string) => apiFetch<ApiEmployee>(`/employees/${id}`, { token }),
  createEmployee: (token: string, input: EmployeeInput) =>
    apiFetch<CreatedEmployee>("/employees", { method: "POST", body: input, token }),
  updateEmployee: (token: string, id: string, input: Partial<EmployeeInput>) =>
    apiFetch<ApiEmployee>(`/employees/${id}`, { method: "PATCH", body: input, token }),
  branches: (token: string) => apiFetch<ApiBranch[]>("/branches", { token }),
  roles: (token: string) => apiFetch<ApiRoleSummary[]>("/roles", { token }),
};
