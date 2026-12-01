import { useEffect, useState } from "react";
import { getAlerts, getAssets, getWorkOrders } from "../services/api";
import type { Alert, Asset, PaginatedResponse, WorkOrder } from "../services/api";

type OverviewData = { alerts: Alert[]; workOrders: WorkOrder[] };
type LoadResult<T> = { data: T; error?: never } | { data?: never; error: string };

export function useDashboardData(
  includeOverview: boolean, workOrdersRevision: number, alertsRevision: number, assetsRevision: number,
) {
  const [inventory, setInventory] = useState<LoadResult<PaginatedResponse<Asset>>>();
  const [overview, setOverview] = useState<LoadResult<OverviewData>>();

  useEffect(() => {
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
  }, [assetsRevision]);

  useEffect(() => {
    if (!includeOverview) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;

    async function loadOverview() {
      try {
        const [alerts, workOrders] = await Promise.all([getAlerts({ signal }), getWorkOrders({ signal })]);
        if (!signal.aborted) {
          setOverview({ data: { alerts: alerts.items, workOrders: workOrders.items } });
        }
      } catch (error) {
        if (!signal.aborted) {
          setOverview({ error: error instanceof Error ? error.message : "Could not load the maintenance summary." });
        }
      }
    }

    void loadOverview();
    return () => controller.abort();
  }, [includeOverview, workOrdersRevision, alertsRevision]);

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
    alerts: overview?.data?.alerts ?? [],
    workOrders: overview?.data?.workOrders ?? [],
    loading: !inventory || (includeOverview && !overview),
    error: inventory?.error ?? (includeOverview ? overview?.error : undefined),
  };
}
