import { apiFetch } from "./api";
import { withBranch } from "./branch-query";

export interface ApiSoItem {
  id: string;
  product: { id: string; sku: string; name: string };
  quantity: number;
  quantityFulfilled: number;
  outstanding: number;
  unitPrice: number;
}

export interface ApiSalesOrder {
  id: string;
  number: string;
  status: string;
  invoiceNo: string | null;
  customer: { id: string; code: string; name: string };
  warehouse: { id: string; code: string };
  branch: { id: string; code: string };
  requestedBy: string | null;
  expectedDate: string | null;
  total: number;
  ordered: number;
  fulfilled: number;
  items: ApiSoItem[];
  dispatches: { id: string; number: string; postedAt: string }[];
}

export interface ApiSoList {
  items: ApiSalesOrder[];
  total: number;
}

export interface DispatchLineInput {
  soItemId: string;
  quantity: number;
}

export interface DispatchResult {
  id: string;
  number: string;
  duplicate: boolean;
  status: string;
}

export const salesApi = {
  orders: (token: string, branch?: string) =>
    apiFetch<ApiSoList>(withBranch("/sales-orders?pageSize=100", branch), { token }),
  createOrder: (
    token: string,
    input: {
      customerId: string;
      warehouseId: string;
      lines: { productId: string; quantity: number; unitPrice: number }[];
    }
  ) => apiFetch<ApiSalesOrder>("/sales-orders", { method: "POST", body: input, token }),
  confirm: (token: string, id: string) =>
    apiFetch<ApiSalesOrder>(`/sales-orders/${id}/confirm`, { method: "POST", token }),
  cancel: (token: string, id: string) =>
    apiFetch<ApiSalesOrder>(`/sales-orders/${id}/cancel`, { method: "POST", token }),
  dispatch: (token: string, id: string, lines: DispatchLineInput[], idempotencyKey: string) =>
    apiFetch<DispatchResult>(`/sales-orders/${id}/dispatch`, {
      method: "POST",
      body: { lines, idempotencyKey },
      token,
    }),
};
