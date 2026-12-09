import { apiFetch } from "./api";

export interface ApiTransferItem {
  id: string;
  product: { id: string; sku: string; name: string };
  requested: number;
  dispatched: number;
  received: number;
  outstanding: number;
}

export interface ApiTransfer {
  id: string;
  number: string;
  status: string;
  from: { id: string; code: string };
  to: { id: string; code: string };
  requestedBy: string | null;
  approvedBy: string | null;
  notes: string | null;
  createdAt: string;
  requested: number;
  dispatched: number;
  received: number;
  items: ApiTransferItem[];
}

export interface ApiStockCountItem {
  id: string;
  product: { id: string; sku: string; name: string };
  system: number;
  counted: number | null;
  variance: number | null;
}

export interface ApiStockCount {
  id: string;
  number: string;
  status: string;
  warehouse: { id: string; code: string };
  countedBy: string | null;
  approvedBy: string | null;
  notes: string | null;
  createdAt: string;
  itemsCount: number;
  countedLines: number;
  variance: number;
  items: ApiStockCountItem[];
}

export const stockApi = {
  transfers: (token: string) => apiFetch<{ items: ApiTransfer[] }>("/transfers?pageSize=100", { token }),
  approveTransfer: (token: string, id: string) =>
    apiFetch<ApiTransfer>(`/transfers/${id}/approve`, { method: "POST", token }),
  dispatchTransfer: (token: string, id: string, idempotencyKey: string) =>
    apiFetch<ApiTransfer & { duplicate: boolean }>(`/transfers/${id}/dispatch`, {
      method: "POST",
      body: { idempotencyKey },
      token,
    }),
  receiveTransfer: (
    token: string,
    id: string,
    lines: { transferItemId: string; quantity: number }[],
    idempotencyKey: string
  ) =>
    apiFetch<ApiTransfer & { duplicate: boolean; complete: boolean }>(`/transfers/${id}/receive`, {
      method: "POST",
      body: { lines, idempotencyKey },
      token,
    }),

  counts: (token: string) => apiFetch<ApiStockCount[]>("/stock-counts", { token }),
  createCount: (token: string, warehouseId: string, notes?: string) =>
    apiFetch<ApiStockCount>("/stock-counts", { method: "POST", body: { warehouseId, notes }, token }),
  saveCountLines: (token: string, id: string, lines: { itemId: string; countedQuantity: number }[]) =>
    apiFetch<ApiStockCount>(`/stock-counts/${id}`, { method: "PATCH", body: { lines }, token }),
  approveCount: (token: string, id: string) =>
    apiFetch<ApiStockCount>(`/stock-counts/${id}/approve`, { method: "POST", token }),
  postCount: (token: string, id: string, idempotencyKey: string) =>
    apiFetch<ApiStockCount & { duplicate: boolean }>(`/stock-counts/${id}/post`, {
      method: "POST",
      body: { idempotencyKey },
      token,
    }),
};
