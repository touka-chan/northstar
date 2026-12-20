import { apiFetch } from "./api";
import type { OrgStatus } from "./org";

export interface ApiOrgBranchWarehouse {
  id: string;
  code: string;
  name: string;
}

export interface ApiOrgBranch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  status: string;
  warehouses: ApiOrgBranchWarehouse[];
}

export interface ApiOrgWarehouse {
  id: string;
  code: string;
  name: string;
  address: string | null;
  status: string;
  branchId: string;
}

export interface BranchInput {
  code?: string;
  name?: string;
  address?: string;
  status?: OrgStatus;
}

export interface WarehouseInput {
  code?: string;
  name?: string;
  branchId?: string;
  address?: string;
  status?: OrgStatus;
}

export const orgApi = {
  branches: (token: string) => apiFetch<ApiOrgBranch[]>("/branches", { token }),
  createBranch: (token: string, input: BranchInput) =>
    apiFetch<ApiOrgBranch>("/branches", { method: "POST", body: input, token }),
  updateBranch: (token: string, id: string, input: BranchInput) =>
    apiFetch<ApiOrgBranch>(`/branches/${id}`, { method: "PATCH", body: input, token }),
  /** `status` defaults to Active-only on the API; pass "All" for the management list. */
  warehouses: (token: string, status: OrgStatus | "All" = "All") =>
    apiFetch<ApiOrgWarehouse[]>(`/warehouses?status=${status}`, { token }),
  createWarehouse: (token: string, input: WarehouseInput) =>
    apiFetch<ApiOrgWarehouse>("/warehouses", { method: "POST", body: input, token }),
  updateWarehouse: (token: string, id: string, input: WarehouseInput) =>
    apiFetch<ApiOrgWarehouse>(`/warehouses/${id}`, { method: "PATCH", body: input, token }),
};
