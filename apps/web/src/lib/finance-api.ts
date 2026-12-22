import { apiFetch } from "./api";
import { withBranch } from "./branch-query";

export interface ApiInvoicePayment {
  id: string;
  number: string;
  amount: number;
  method: string;
  reference: string;
  status: string;
  paidAt: string;
}

export interface ApiInvoice {
  id: string;
  number: string;
  customer: { id: string; code: string; name: string };
  branch: { id: string; code: string };
  salesOrder: { id: string; number: string } | null;
  issueDate: string;
  dueDate: string;
  voided: boolean;
  total: number;
  paid: number;
  balance: number;
  status: string;
  payments: ApiInvoicePayment[];
}

export interface ApiInvoiceList {
  items: ApiInvoice[];
  total: number;
}

export interface PaymentInput {
  amount: number;
  method: string;
  reference: string;
  idempotencyKey: string;
}

export interface PaymentResult {
  payment: { id: string; number: string; duplicate: boolean };
  invoice: ApiInvoice;
}

export interface ApiPayment {
  id: string;
  number: string;
  invoice: { id: string; number: string; customer: string };
  amount: number;
  method: string;
  reference: string;
  status: string;
  paidAt: string;
}

export const financeApi = {
  invoices: (token: string, branch?: string) =>
    apiFetch<ApiInvoiceList>(withBranch("/invoices?pageSize=100", branch), { token }),
  payments: (token: string) => apiFetch<{ items: ApiPayment[]; total: number }>("/payments?pageSize=100", { token }),
  recordPayment: (token: string, invoiceId: string, input: PaymentInput) =>
    apiFetch<PaymentResult>(`/invoices/${invoiceId}/payments`, { method: "POST", body: input, token }),
};
