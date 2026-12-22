import { apiFetch } from "./api";
import { withBranch } from "./branch-query";

export interface ApiPoItem {
  id: string;
  product: { id: string; sku: string; name: string };
  quantityOrdered: number;
  quantityReceived: number;
  outstanding: number;
  unitCost: number;
}

export interface ApiPoReceipt {
  id: string;
  number: string;
  postedAt: string;
  accepted: number;
}

export interface ApiPurchaseOrder {
  id: string;
  number: string;
  status: string;
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string };
  branch: { id: string; code: string };
  expectedDate: string | null;
  terms: string | null;
  notes: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  total: number;
  ordered: number;
  received: number;
  items: ApiPoItem[];
  receipts: ApiPoReceipt[];
}

export interface ApiPoList {
  items: ApiPurchaseOrder[];
  total: number;
}

export interface ReceiptLineInput {
  poItemId: string;
  received: number;
  accepted: number;
  rejected: number;
  damaged: number;
}

export interface ReceiptResult {
  id: string;
  number: string;
  duplicate: boolean;
  purchaseOrderStatus: string;
}

export interface ApiGoodsReceipt {
  id: string;
  number: string;
  status: string;
  purchaseOrder: { id: string; number: string; supplier: string };
  warehouse: { id: string; code: string };
  accepted: number;
  rejected: number;
  damaged: number;
  postedAt: string;
  receivedBy: string;
}

export interface ApiReceiptList {
  items: ApiGoodsReceipt[];
  total: number;
}

export interface ApiGoodsReceiptDetail {
  id: string;
  number: string;
  status: string;
  purchaseOrder: { id: string; number: string; supplier: string };
  warehouse: { id: string; code: string; name: string };
  receivedBy: string;
  postedAt: string;
  notes: string | null;
  totals: { received: number; accepted: number; rejected: number; damaged: number };
  items: {
    id: string;
    product: { id: string; sku: string; name: string };
    received: number;
    accepted: number;
    rejected: number;
    damaged: number;
  }[];
}

export const purchasingApi = {
  orders: (token: string, branch?: string) =>
    apiFetch<ApiPoList>(withBranch("/purchase-orders?pageSize=100", branch), { token }),
  receipts: (token: string) => apiFetch<ApiReceiptList>("/goods-receipts?pageSize=100", { token }),
  receipt: (token: string, id: string) => apiFetch<ApiGoodsReceiptDetail>(`/goods-receipts/${id}`, { token }),
  createOrder: (
    token: string,
    input: {
      supplierId: string;
      warehouseId: string;
      expectedDate?: string;
      terms?: string;
      notes?: string;
      lines: { productId: string; quantity: number; unitCost: number }[];
    }
  ) => apiFetch<ApiPurchaseOrder>("/purchase-orders", { method: "POST", body: input, token }),
  submit: (token: string, id: string) =>
    apiFetch<ApiPurchaseOrder>(`/purchase-orders/${id}/submit`, { method: "POST", token }),
  approve: (token: string, id: string) =>
    apiFetch<ApiPurchaseOrder>(`/purchase-orders/${id}/approve`, { method: "POST", token }),
  reject: (token: string, id: string) =>
    apiFetch<ApiPurchaseOrder>(`/purchase-orders/${id}/reject`, { method: "POST", token }),
  receive: (token: string, id: string, lines: ReceiptLineInput[], idempotencyKey: string) =>
    apiFetch<ReceiptResult>(`/purchase-orders/${id}/receipts`, {
      method: "POST",
      body: { lines, idempotencyKey },
      token,
    }),
};
