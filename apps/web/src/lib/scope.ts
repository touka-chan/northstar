/**
 * Branch data scope (SRS §4.1, FR-ORG-005, BR-015).
 *
 * Two separate layers:
 *  - Permissions (lib/access.ts): what a role may do.
 *  - Branch scope (this file): which branches' records they may see.
 *
 * Users can be assigned to one or more branches; company-wide roles see all.
 * The API is the real boundary - this drives the UI only.
 *
 * BRANCHES / ROLE_BRANCH_SCOPE below are the demo-mode fallback (no API
 * session). Signed-in screens load the real branch list from GET /branches
 * (see components/scope-provider.tsx) and must not filter it against these
 * constants.
 */

import type { Role } from "./access";

export const BRANCHES = [
  { code: "MNL", label: "Manila" },
  { code: "QC", label: "Quezon City" },
  { code: "CV", label: "Cavite" },
] as const;

export type BranchCode = (typeof BRANCHES)[number]["code"];

const ALL_BRANCHES: BranchCode[] = BRANCHES.map((branch) => branch.code);

/** Which branches each role may see. "all" = company-wide. */
export const ROLE_BRANCH_SCOPE: Record<Role, "all" | BranchCode[]> = {
  "Company Owner": "all",
  "Super Admin": "all",
  "Company Admin": "all",
  "Branch Manager": ["MNL"],
  "Purchasing Officer": ["MNL", "QC"],
  "Warehouse Staff": ["QC"],
  "Inventory Officer": ["CV"],
  "Sales Staff": ["MNL"],
  "Finance Officer": "all",
  "HR Officer": "all",
  Auditor: "all",
  "Demo Viewer": "all",
};

export function allowedBranches(role: Role): BranchCode[] {
  const scope = ROLE_BRANCH_SCOPE[role];
  return scope === "all" ? ALL_BRANCHES : scope;
}

export function hasCompanyWideScope(role: Role): boolean {
  return ROLE_BRANCH_SCOPE[role] === "all";
}

/** "MNL-MAIN" → "MNL"; "MNL" → "MNL"; anything unprefixed → "". No allowlist. */
export function branchCodePrefix(location: string | number | undefined): string {
  if (location === undefined) return "";
  const value = String(location).trim();
  if (!value) return "";
  return value.split("-")[0].toUpperCase();
}

/** Demo-mode helper: prefix, but only when it is one of the demo branches. */
export function branchOf(location: string | number | undefined): string {
  const first = branchCodePrefix(location);
  return BRANCHES.some((branch) => branch.code === first) ? first : "";
}

export const branchLabel = (code: string): string =>
  BRANCHES.find((branch) => branch.code === code)?.label ?? code;

/** Name for a branch code from an API-loaded list, falling back to the code. */
export const branchNameFor = (code: string, branches: readonly { code: string; name: string }[]): string =>
  branches.find((branch) => branch.code === code)?.name ?? branchLabel(code);
