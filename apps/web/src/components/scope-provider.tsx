"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { allowedBranches, BRANCHES, branchCodePrefix, branchNameFor, hasCompanyWideScope } from "@/lib/scope";
import { orgApi, type ApiOrgBranch } from "@/lib/org-api";
import { useSession } from "./session-provider";

interface ScopeValue {
  /** Selected branch code, or "all" for the consolidated view. */
  branch: string;
  setBranch: (branch: string) => void;
  /** Branch codes visible to this user. From GET /branches in API mode. */
  allowed: string[];
  /** Branches loaded from GET /api/branches in API mode; demo fallback otherwise. */
  branches: ApiOrgBranch[];
  /** Display name for a code, from the loaded branch list. */
  branchName: (code: string) => string;
  /** Re-fetches GET /branches (after creating/editing a branch). */
  refreshBranches: () => void;
  canSeeAll: boolean;
  /** True when a record's location is visible in the current scope. */
  inScope: (location: string | number | undefined) => boolean;
}

const ScopeContext = createContext<ScopeValue | null>(null);
const BRANCH_KEY = "northstar-branch";

const DEMO_BRANCHES: ApiOrgBranch[] = BRANCHES.map((branch) => ({
  id: branch.code,
  code: branch.code,
  name: branch.label,
  address: null,
  status: "Active",
  warehouses: [],
}));

export function ScopeProvider({ children }: { children: ReactNode }) {
  const { role, apiUser, token } = useSession();
  const [apiBranches, setApiBranches] = useState<ApiOrgBranch[] | null>(null);
  const [version, setVersion] = useState(0);
  const apiUserId = apiUser?.id;
  // apiUser identity (not just id): refreshUser() after a branch grant must
  // re-run this fetch so the switcher picks the new branch up.
  const apiUserIdentity = apiUser;

  // Load the real branch list from the API; the endpoint already scopes it
  // (company-wide sees every branch, scoped users see their assignments, and
  // a newly granted branch appears here after creation/reactivation).
  useEffect(() => {
    if (!apiUserId || !token) return;
    let cancelled = false;
    orgApi
      .branches(token)
      .then((branches) => {
        if (!cancelled) setApiBranches(branches);
      })
      .catch(() => {
        /* keep the profile-derived list below */
      });
    return () => {
      cancelled = true;
    };
  }, [apiUserId, apiUserIdentity, token, version]);

  const profileBranches = useMemo<ApiOrgBranch[] | null>(
    () => (apiUser ? apiUser.branches.map((entry) => ({ ...entry, address: null, status: "Active", warehouses: [] })) : null),
    [apiUser]
  );
  const branches = apiBranches ?? profileBranches ?? DEMO_BRANCHES;

  const allowed = useMemo<string[]>(() => {
    if (apiUser) return branches.map((branch) => branch.code);
    return allowedBranches(role);
  }, [apiUser, branches, role]);
  const canSeeAll = apiUser ? apiUser.companyWide : hasCompanyWideScope(role);
  const [branch, setBranchState] = useState<string>("all");

  const branchName = useCallback((code: string) => branchNameFor(code, branches), [branches]);
  const refreshBranches = useCallback(() => setVersion((current) => current + 1), []);

  // Re-validate the selection whenever the role or API profile changes.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(BRANCH_KEY);
    } catch {
      /* storage unavailable */
    }
    if (saved === "all" || (saved && allowed.includes(saved))) {
      setBranchState(saved);
    } else {
      // "all" means every branch this user may see; a single-branch user is
      // still limited to that branch by inScope.
      setBranchState("all");
    }
  }, [allowed]);

  const setBranch = useCallback((next: string) => {
    setBranchState(next);
    try {
      window.localStorage.setItem(BRANCH_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const knownCodes = useMemo(
    () => Array.from(new Set([...branches.map((entry) => entry.code), ...BRANCHES.map((entry) => entry.code)])),
    [branches]
  );

  const inScope = useCallback(
    (location: string | number | undefined) => {
      const code = branchCodePrefix(location);
      if (!code || !knownCodes.includes(code)) return true;
      if (branch === "all") {
        return canSeeAll ? true : allowed.includes(code);
      }
      return code === branch;
    },
    [branch, canSeeAll, allowed, knownCodes]
  );

  const value = useMemo<ScopeValue>(
    () => ({ branch, setBranch, allowed, branches, branchName, refreshBranches, canSeeAll, inScope }),
    [branch, setBranch, allowed, branches, branchName, refreshBranches, canSeeAll, inScope]
  );

  return <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>;
}

export function useScope(): ScopeValue {
  const context = useContext(ScopeContext);
  if (!context) throw new Error("useScope must be used inside ScopeProvider");
  return context;
}
