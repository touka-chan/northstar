import { apiFetch } from "./api";

export interface ApiCompanySettings {
  displayName: string;
  legalName: string;
  address: string | null;
  baseCurrency: string;
  timezone: string;
}

export interface ApiStockSettings {
  overReceiptTolerancePct: number;
}

export interface ApiSettings {
  company: ApiCompanySettings;
  stock: ApiStockSettings;
}

export interface SettingsPatch {
  company?: Partial<Pick<ApiCompanySettings, "displayName" | "legalName" | "address">>;
  stock?: Partial<ApiStockSettings>;
}

export const settingsApi = {
  get: (token: string) => apiFetch<ApiSettings>("/settings", { token }),
  update: (token: string, patch: SettingsPatch) =>
    apiFetch<ApiSettings>("/settings", { method: "PATCH", body: patch, token }),
};
