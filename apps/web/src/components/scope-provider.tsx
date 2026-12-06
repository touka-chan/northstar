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
import { allowedBranches, BRANCHES, branchOf, hasCompanyWideScope, type BranchCode } from "@/lib/scope";
import { useSession } from "./session-provider";

interface ScopeValue {
  /** Selected branch code, or "all" for the consolidated view. */
  branch: string;
  setBranch: (branch: string) => void;
  allowed: BranchCode[];
  canSeeAll: boolean;
  /** True when a record's location is visible in the current scope. */
  inScope: (location: string | number | undefined) => boolean;
}

const ScopeContext = createContext<ScopeValue | null>(null);
const BRANCH_KEY = "northstar-branch";

export function ScopeProvider({ children }: { children: ReactNode }) {
  const { role, apiUser } = useSession();
  const allowed = useMemo<BranchCode[]>(() => {
    if (apiUser) {
      const codes = apiUser.branches
        .map((entry) => entry.code)
        .filter((code): code is BranchCode => BRANCHES.some((branch) => branch.code === code));
      if (codes.length > 0) return codes;
    }
    return allowedBranches(role);
  }, [apiUser, role]);
  const canSeeAll = apiUser ? apiUser.companyWide : hasCompanyWideScope(role);
  const [branch, setBranchState] = useState<string>("all");

  // Re-validate the selection whenever the role or API profile changes.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(BRANCH_KEY);
    } catch {
      /* storage unavailable */
    }
    if (saved === "all" || (saved && allowed.includes(saved as BranchCode))) {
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

  const inScope = useCallback(
    (location: string | number | undefined) => {
      const code = branchOf(location);
      if (code === "") return true;
      if (branch === "all") {
        return canSeeAll ? true : allowed.includes(code as BranchCode);
      }
      return code === branch;
    },
    [branch, canSeeAll, allowed]
  );

  const value = useMemo<ScopeValue>(
    () => ({ branch, setBranch, allowed, canSeeAll, inScope }),
    [branch, setBranch, allowed, canSeeAll, inScope]
  );

  return <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>;
}

export function useScope(): ScopeValue {
  const context = useContext(ScopeContext);
  if (!context) throw new Error("useScope must be used inside ScopeProvider");
  return context;
}
