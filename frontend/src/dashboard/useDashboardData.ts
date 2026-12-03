import { useEffect, useState } from "react";
import { getAssets, getDashboardSummary } from "../services/api";
import type { AssetWithTelemetry, DashboardSummary, PaginatedResponse } from "../services/api";

type LoadResult<T> = { data: T; error?: never } | { data?: never; error: string };

export function useDashboardData(
  includeOverview: boolean, workOrdersRevision: number, alertsRevision: number, assetsRevision: number,
  assetListRefresh?: number,
) {
  const [inventory, setInventory] = useState<LoadResult<PaginatedResponse<AssetWithTelemetry>>>();
  const [overview, setOverview] = useState<LoadResult<DashboardSummary>>();

  useEffect(() => {
    if (includeOverview) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;

    async function loadAssets() {
      try {
        const data = await getAssets({ signal });
        if (!signal.aborted) {
          setInventory({ data });
        }
      } catch (error) {
        if (!signal.aborted) {
          setInventory({ error: error instanceof Error ? error.message : "Could not load assets." });
        }
      }
    }

    void loadAssets();
    return () => controller.abort();
  }, [includeOverview, assetsRevision, assetListRefresh]);

  useEffect(() => {
    if (!includeOverview) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;

    async function loadOverview() {
      try {
        const data = await getDashboardSummary(signal);
        if (!signal.aborted) {
          setOverview({ data });
        }
      } catch (error) {
        if (!signal.aborted) {
          setOverview({ error: error instanceof Error ? error.message : "Could not load the maintenance summary." });
        }
      }
    }

    void loadOverview();
    return () => controller.abort();
  }, [includeOverview, workOrdersRevision, alertsRevision, assetsRevision]);

  function removeAsset(id: number) {
    setInventory((previous) => previous?.data ? {
      data: {
        ...previous.data,
        items: previous.data.items.filter((asset) => asset.id !== id),
        total: Math.max(0, previous.data.total - 1),
      },
    } : previous);
  }

  return {
    removeAsset,
    assets: inventory?.data?.items ?? [],
    assetTotal: inventory?.data?.total ?? 0,
    summary: overview?.data,
    loading: includeOverview ? !overview : !inventory,
    error: includeOverview ? overview?.error : inventory?.error,
  };
}
