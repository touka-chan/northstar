"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import { ApiError } from "@/lib/api";
import { purchasingApi, type ApiPurchaseOrder } from "@/lib/purchasing-api";

/** Loads purchase orders from the API when signed in. */
export function usePurchaseOrders() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [orders, setOrders] = useState<ApiPurchaseOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    purchasingApi
      .orders(token)
      .then((data) => {
        if (!cancelled) setOrders(data.items);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Could not load purchase orders.");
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

export type PurchaseOrders = ReturnType<typeof usePurchaseOrders>;
