import type { Asset } from "../services/api";

export function isOperationalAsset(status: string): boolean {
  return ["active", "online"].includes(status.toLowerCase());
}

export function isOpen(status: string): boolean {
  return ["open", "in_progress"].includes(status.toLowerCase());
}

export function getAssetStatusClass(status: string): string {
  const normalizedStatus = status.toLowerCase();

  if (isOperationalAsset(status)) {
    return "online";
  }

  if (["maintenance", "warning"].includes(normalizedStatus)) {
    return "warning";
  }

  return "offline";
}

export function getPriorityClass(priority: string): string {
  const normalizedPriority = priority.toLowerCase();

  if (normalizedPriority === "critical") {
    return "critical";
  }

  if (normalizedPriority === "high") {
    return "high";
  }

  return "warning";
}

export function formatStatus(status: string): string {
  return status.replace(/_/g, " ");
}

export function formatDateTime(date: string): string {
  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Unknown date";
  }

  return parsedDate.toLocaleString();
}

export function getAssetName(assets: Asset[], id: number): string {
  return assets.find((asset) => asset.id === id)?.name ?? `Asset #${id}`;
}
