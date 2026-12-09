"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import { ApiError } from "@/lib/api";
import { hrApi, type ApiEmployee } from "@/lib/hr-api";

/** Loads employees from the API when signed in. */
export function useEmployees() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [rows, setRows] = useState<ApiEmployee[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    hrApi
      .employees(token)
      .then((data) => {
        if (!cancelled) setRows(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load employees.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  return { apiMode, token, rows, loading, error, reload: () => setVersion((current) => current + 1) };
}

export type Employees = ReturnType<typeof useEmployees>;
