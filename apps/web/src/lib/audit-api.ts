import { apiFetch } from "./api";

export interface ApiAuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  outcome: string;
  actor: string;
  branch: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ApiAuditLogList {
  items: ApiAuditLog[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditLogQuery {
  page?: number;
  pageSize?: number;
  branch?: string;
  action?: string;
  outcome?: "Success" | "Denied";
}

export const auditApi = {
  logs: (token: string, query: AuditLogQuery = {}) => {
    const params = new URLSearchParams();
    params.set("page", String(query.page ?? 1));
    params.set("pageSize", String(query.pageSize ?? 20));
    if (query.branch) params.set("branch", query.branch);
    if (query.action) params.set("action", query.action);
    if (query.outcome) params.set("outcome", query.outcome);
    return apiFetch<ApiAuditLogList>(`/audit-logs?${params.toString()}`, { token });
  },
};
