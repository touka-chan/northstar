import { apiFetch } from "./api";

export interface ApiQuotationItem {
  id: string;
  product: { id: string; sku: string; name: string };
  quantity: number;
  unitPrice: number;
}

export interface ApiQuotation {
  id: string;
  number: string;
  status: string;
  customer: { id: string; code: string; name: string };
  branch: { id: string; code: string };
  validUntil: string | null;
  notes: string | null;
  total: number;
  items: ApiQuotationItem[];
}

export interface ApiQuotationList {
  items: ApiQuotation[];
  total: number;
}

export const quotationsApi = {
  list: (token: string) => apiFetch<ApiQuotationList>("/quotations?pageSize=100", { token }),
  create: (
    token: string,
    input: {
      customerId: string;
      branchId: string;
      validUntil?: string;
      notes?: string;
      lines: { productId: string; quantity: number; unitPrice: number }[];
    }
  ) => apiFetch<ApiQuotation>("/quotations", { method: "POST", body: input, token }),
  setStatus: (token: string, id: string, status: string) =>
    apiFetch<ApiQuotation>(`/quotations/${id}/status`, { method: "PATCH", body: { status }, token }),
};
