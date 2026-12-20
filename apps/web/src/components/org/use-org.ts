"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import { orgApi, type ApiOrgBranch, type ApiOrgWarehouse } from "@/lib/org-api";
import { ApiError } from "@/lib/api";

/**
 * Loads branches and warehouses (all statuses) from the API when signed in.
 * In demo mode it stays idle and screens fall back to the demo registry.
 */
export function useOrg() {
  const { apiUser, token, refreshUser } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [branches, setBranches] = useState<ApiOrgBranch[]>([]);
  const [warehouses, setWarehouses] = useState<ApiOrgWarehouse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([orgApi.branches(token), orgApi.warehouses(token, "All")])
      .then(([branchList, warehouseList]) => {
        if (cancelled) return;
        setBranches(branchList);
        setWarehouses(warehouseList);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof ApiError ? cause.message : "Could not load organization data.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  // A branch mutation can grant branches to company-wide users on the API, so
  // also refresh the session profile (the scope switcher re-reads it).
  const refreshAll = useCallback(() => {
    reload();
    void refreshUser();
  }, [reload, refreshUser]);

  return { apiMode, token, branches, warehouses, loading, error, reload, refreshAll };
}

export type Org = ReturnType<typeof useOrg>;
