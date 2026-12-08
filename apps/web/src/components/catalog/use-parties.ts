"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import { ApiError } from "@/lib/api";
import { catalogApi, type ApiParty } from "@/lib/catalog-api";

/** Loads suppliers or customers from the API when signed in. */
export function useParties(kind: "suppliers" | "customers") {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [rows, setRows] = useState<ApiParty[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (kind === "suppliers" ? catalogApi.suppliers(token) : catalogApi.customers(token))
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load records.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, kind, version]);

  return { apiMode, token, rows, loading, error, reload: () => setVersion((current) => current + 1) };
}

export type Parties = ReturnType<typeof useParties>;
