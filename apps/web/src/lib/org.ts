/**
 * Client-side validation for branch/warehouse forms, mirroring the API DTOs
 * in apps/api/src/org/dto/org.dto.ts (code pattern, name/address lengths).
 * The API remains the real boundary (duplicate-code 409s, deactivation
 * guards); these checks only fail fast with the same rules.
 */

export const ORG_CODE_PATTERN = /^[A-Za-z0-9-]{2,10}$/;

export type OrgStatus = "Active" | "Inactive";

export type OrgField = "code" | "name" | "address" | "branchId" | "status";
export type OrgFieldErrors = Partial<Record<OrgField, string>>;

export const normalizeOrgCode = (code: string): string => code.trim().toUpperCase();

function validateName(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed.length < 2) return "Name must be at least 2 characters.";
  if (trimmed.length > 120) return "Name must be at most 120 characters.";
  return undefined;
}

function validateAddress(address: string): string | undefined {
  if (address.trim().length > 300) return "Address must be at most 300 characters.";
  return undefined;
}

function validateCode(code: string): string | undefined {
  if (!ORG_CODE_PATTERN.test(code.trim())) return "Code must be 2-10 letters, digits or hyphens.";
  return undefined;
}

function validateStatus(status: string): string | undefined {
  return status === "Active" || status === "Inactive" ? undefined : "Status is required.";
}

export function validateBranchForm(values: { code: string; name: string; address: string }): OrgFieldErrors {
  const errors: OrgFieldErrors = {};
  const code = validateCode(values.code);
  if (code) errors.code = code;
  const name = validateName(values.name);
  if (name) errors.name = name;
  const address = validateAddress(values.address);
  if (address) errors.address = address;
  return errors;
}

export function validateWarehouseForm(values: {
  code: string;
  name: string;
  address: string;
  branchId: string;
  status: string;
  /** Status of the selected parent branch, when known (mirrors the API guard). */
  branchStatus?: string;
}): OrgFieldErrors {
  const errors: OrgFieldErrors = {};
  const code = validateCode(values.code);
  if (code) errors.code = code;
  const name = validateName(values.name);
  if (name) errors.name = name;
  const address = validateAddress(values.address);
  if (address) errors.address = address;
  if (!values.branchId) {
    errors.branchId = "Branch is required.";
  } else if (values.branchStatus !== undefined && values.branchStatus !== "Active" && values.status === "Active") {
    errors.branchId = "Branch is inactive; reactivate it before adding an active warehouse.";
  }
  const status = validateStatus(values.status);
  if (status) errors.status = status;
  return errors;
}

export const hasOrgErrors = (errors: OrgFieldErrors): boolean => Object.keys(errors).length > 0;
