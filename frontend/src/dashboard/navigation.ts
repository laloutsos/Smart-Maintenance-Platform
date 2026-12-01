import { useSyncExternalStore } from "react";

export const dashboardSections = {
  overview: "Overview",
  assets: "Assets",
  alerts: "Alerts",
  "work-orders": "Work Orders",
  analytics: "Analytics",
} as const;

export type DashboardSection = keyof typeof dashboardSections;

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function getSection(): DashboardSection {
  const section = window.location.hash.slice(1);
  return Object.hasOwn(dashboardSections, section) ? section as DashboardSection : "overview";
}

export function useDashboardSection() {
  return useSyncExternalStore(subscribe, getSection);
}
