import { apiFetch } from "./api";
import { withBranch } from "./branch-query";

export interface ApiBalance {
  id: string;
  product: { id: string; sku: string; name: string; reorderLevel: number };
  warehouse: { id: string; code: string; name: string };
  onHand: number;
  reserved: number;
  available: number;
  status: string;
}

export interface ApiBalanceList {
  items: ApiBalance[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiMovement {
  id: string;
  movementType: string;
  quantity: number;
  balanceAfter: number;
  sourceType: string;
  reference: string | null;
  reason: string | null;
  postedAt: string;
  actor: string;
  product: { id: string; sku: string; name: string };
  warehouse: { id: string; code: string };
}

export interface ApiMovementList {
  items: ApiMovement[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdjustmentInput {
  productId: string;
  warehouseId: string;
  type: "increase" | "decrease";
  quantity: number;
  reason: string;
  reference?: string;
  idempotencyKey?: string;
}

export interface AdjustmentResult {
  id: string;
  duplicate: boolean;
  quantity: number;
  onHand: number;
  available: number;
  product: { id: string; sku: string; name: string };
  warehouse: { id: string; code: string };
  postedAt: string;
}

export const inventoryApi = {
  balances: (token: string, branch?: string) =>
    apiFetch<ApiBalanceList>(withBranch("/inventory/balances?pageSize=100", branch), { token }),
  movements: (
    token: string,
    params: { productId?: string; warehouse?: string; type?: string } = {}
  ) => {
    const query = new URLSearchParams({ pageSize: "50" });
    if (params.productId) query.set("productId", params.productId);
    if (params.warehouse) query.set("warehouse", params.warehouse);
    if (params.type) query.set("type", params.type);
    return apiFetch<ApiMovementList>(`/inventory/movements?${query.toString()}`, { token });
  },
  adjust: (token: string, input: AdjustmentInput) =>
    apiFetch<AdjustmentResult>("/inventory/adjustments", { method: "POST", body: input, token }),
};
