import { useSyncExternalStore } from "react";

export const dashboardSections = {
  overview: "Overview",
  assets: "Assets",
  alerts: "Alerts",
  "work-orders": "Work Orders",
  analytics: "Analytics",
  "ml-report": "ML Report",
} as const;

export type DashboardSection = keyof typeof dashboardSections;

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function getHash() {
  return window.location.hash.slice(1);
}

type DashboardFilters = {
  status?: string;
  outcome?: string;
  asset?: number;
  warning?: number;
};

export function dashboardHref(section: DashboardSection, filters: DashboardFilters = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") {
      params.set(name, String(value));
    }
  }
  return params.size ? `#${section}?${params}` : `#${section}`;
}

function readId(value: string | null) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function useDashboardRoute() {
  const hash = useSyncExternalStore(subscribe, getHash);
  const [route, query] = hash.split("?", 2);
  const section = Object.hasOwn(dashboardSections, route) ? route as DashboardSection : "overview";
  const filters = new URLSearchParams(query);
  return {
    section,
    status: filters.get("status"),
    outcome: filters.get("outcome"),
    assetId: readId(filters.get("asset")),
    warningId: readId(filters.get("warning")),
  };
}
