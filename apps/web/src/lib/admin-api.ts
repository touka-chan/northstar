import { apiFetch } from "./api";

export interface AdminUser {
  id: string;
  email: string;
  status: string;
  name: string | null;
  roles: { id: string; name: string }[];
  branches: string[];
  lastLoginAt: string | null;
}

export interface AdminRole {
  id: string;
  name: string;
  description: string | null;
  users: number;
  permissions: string[];
}

export const adminApi = {
  users: (token: string) => apiFetch<AdminUser[]>("/users", { token }),
  roles: (token: string) => apiFetch<AdminRole[]>("/roles", { token }),
  setRoles: (token: string, userId: string, roleIds: string[]) =>
    apiFetch<{ ok: boolean }>(`/users/${userId}/roles`, { method: "PATCH", body: { roleIds }, token }),
};
