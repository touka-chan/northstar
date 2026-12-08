"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/session-provider";
import {
  catalogApi,
  type ApiCategory,
  type ApiProduct,
  type ApiUnit,
} from "@/lib/catalog-api";
import { ApiError } from "@/lib/api";

/**
 * Loads the product catalog from the API when signed in.
 * In demo mode (no API session) it stays idle and screens fall back to the
 * local demo registry.
 */
export function useCatalog() {
  const { apiUser, token } = useSession();
  const apiMode = Boolean(apiUser && token);
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [units, setUnits] = useState<ApiUnit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!apiMode || !token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([catalogApi.products(token), catalogApi.categories(token), catalogApi.units(token)])
      .then(([productList, categoryList, unitList]) => {
        if (cancelled) return;
        setProducts(productList.items);
        setCategories(categoryList);
        setUnits(unitList);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof ApiError ? cause.message : "Could not load the catalog.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, token, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  return { apiMode, token, products, categories, units, loading, error, reload };
}

export type Catalog = ReturnType<typeof useCatalog>;
