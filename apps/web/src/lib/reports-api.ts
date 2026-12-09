import { apiFetch } from "./api";

export interface SalesReport {
  orderCount: number;
  orderValue: number;
  byStatus: { status: string; count: number; value: number }[];
  topCustomers: { customer: string; count: number; value: number }[];
  byBranch: { branch: string; count: number; value: number }[];
}

export interface InventoryReport {
  totalValue: number;
  byWarehouse: { warehouse: string; onHand: number; reserved: number; inTransit: number; value: number }[];
  lowStock: { sku: string; name: string; warehouse: string; onHand: number; reorderLevel: number }[];
}

export interface PurchasingReport {
  purchaseOrders: number;
  openOrders: number;
  openValue: number;
  overdue: number;
  receivedValue: number;
  byStatus: { status: string; count: number; value: number }[];
  topSuppliers: { supplier: string; count: number; value: number }[];
}

export interface ProductsReport {
  products: number;
  unitsSold: number;
  revenue: number;
  topProducts: { sku: string; units: number; revenue: number }[];
}

export const reportsApi = {
  sales: (token: string) => apiFetch<SalesReport>("/reports/sales", { token }),
  inventory: (token: string) => apiFetch<InventoryReport>("/reports/inventory", { token }),
  purchasing: (token: string) => apiFetch<PurchasingReport>("/reports/purchasing", { token }),
  products: (token: string) => apiFetch<ProductsReport>("/reports/products", { token }),
};
