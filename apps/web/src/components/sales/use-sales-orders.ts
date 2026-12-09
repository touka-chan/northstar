"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import { ApiError } from "@/lib/api";
import { salesApi, type ApiSalesOrder } from "@/lib/sales-api";

/** Loads sales orders from the API when signed in. */
export function useSalesOrders() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [orders, setOrders] = useState<ApiSalesOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    salesApi
      .orders(token)
      .then((data) => {
        if (!cancelled) setOrders(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load sales orders.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  return { apiMode, token, orders, loading, error, reload: () => setVersion((current) => current + 1) };
}

export type SalesOrders = ReturnType<typeof useSalesOrders>;
