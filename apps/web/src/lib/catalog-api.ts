import { apiFetch } from "./api";

export interface ApiProduct {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  category: { id: string; name: string } | null;
  uom: { id: string; code: string; name: string } | null;
  sellingPrice: number;
  purchaseCost: number | null;
  reorderLevel: number;
  status: string;
  updatedAt: string;
}

export interface ProductListResponse {
  items: ApiProduct[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiCategory {
  id: string;
  name: string;
  parentId: string | null;
  status: string;
  products: number;
}

export interface ApiUnit {
  id: string;
  code: string;
  name: string;
  precision: number;
  status: string;
  products: number;
}

export interface ProductInput {
  sku?: string;
  name: string;
  description?: string;
  categoryId?: string;
  uomId?: string;
  sellingPrice: number;
  purchaseCost?: number;
  reorderLevel?: number;
  status?: string;
}

export interface ApiParty {
  id: string;
  code: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  terms: string | null;
  status: string;
  updatedAt: string;
}

export interface PartyInput {
  code?: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  terms?: string;
  status?: string;
}

export const catalogApi = {
  products: (token: string) =>
    apiFetch<ProductListResponse>("/products?pageSize=100", { token }),
  product: (token: string, id: string) => apiFetch<ApiProduct>(`/products/${id}`, { token }),
  categories: (token: string) => apiFetch<ApiCategory[]>("/categories", { token }),
  units: (token: string) => apiFetch<ApiUnit[]>("/units", { token }),
  createProduct: (token: string, input: ProductInput) =>
    apiFetch<ApiProduct>("/products", { method: "POST", body: input, token }),
  updateProduct: (token: string, id: string, input: Partial<ProductInput>) =>
    apiFetch<ApiProduct>(`/products/${id}`, { method: "PATCH", body: input, token }),
  createCategory: (token: string, input: { name: string; parentId?: string }) =>
    apiFetch<ApiCategory>("/categories", { method: "POST", body: input, token }),
  createUnit: (token: string, input: { code: string; name: string; precision?: number }) =>
    apiFetch<ApiUnit>("/units", { method: "POST", body: input, token }),
  suppliers: (token: string) => apiFetch<ApiParty[]>("/suppliers", { token }),
  createSupplier: (token: string, input: PartyInput) =>
    apiFetch<ApiParty>("/suppliers", { method: "POST", body: input, token }),
  updateSupplier: (token: string, id: string, input: Partial<PartyInput>) =>
    apiFetch<ApiParty>(`/suppliers/${id}`, { method: "PATCH", body: input, token }),
  customers: (token: string) => apiFetch<ApiParty[]>("/customers", { token }),
  createCustomer: (token: string, input: PartyInput) =>
    apiFetch<ApiParty>("/customers", { method: "POST", body: input, token }),
  updateCustomer: (token: string, id: string, input: Partial<PartyInput>) =>
    apiFetch<ApiParty>(`/customers/${id}`, { method: "PATCH", body: input, token }),
};
