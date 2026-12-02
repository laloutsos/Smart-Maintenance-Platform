const API_BASE_URL =
    import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export interface Asset {
    id: number;
    name: string;
    asset_type: string;
    location: string;
    status: string;
}

export interface SensorMeasurement {
    id: number;
    asset_id: number;
    temperature_c: number;
    vibration_mm_s: number;
    power_kw: number;
    measured_at: string;
}

export interface DashboardSummary {
    total_assets: number;
    operational_assets: number;
    active_alerts: number;
    open_work_orders: number;
}

export type AssetInput = Pick<Asset, "name" | "asset_type" | "location">;

export const alertStatuses = ["open", "in_progress", "resolved"] as const;
export type AlertStatus = (typeof alertStatuses)[number];

export interface Alert {
    id: number;
    asset_id: number;
    sensor: string;
    value: number;
    threshold: number;
    message: string;
    severity: string;
    status: string;
    detected_at: string;
    last_seen_at: string;
    occurrence_count: number;
}

export const workOrderPriorities = ["low", "medium", "high", "critical"] as const;
export const workOrderStatuses = ["open", "in_progress", "completed", "cancelled"] as const;

export const workOrderOutcomes = {
    confirmed_failure: "Confirmed failure",
    preventive_maintenance: "Preventive maintenance",
    no_fault_found: "No fault found",
} as const;

export type WorkOrderOutcome = keyof typeof workOrderOutcomes;
export type WorkOrderPriority = (typeof workOrderPriorities)[number];
export type WorkOrderStatus = (typeof workOrderStatuses)[number];

export interface WorkOrder {
    id: number;
    asset_id: number;
    alert_id: number | null;
    title: string;
    description: string;
    priority: WorkOrderPriority;
    status: WorkOrderStatus;
    created_at: string;
    completed_at: string | null;
    diagnosis: string | null;
    intervention: string | null;
    outcome: WorkOrderOutcome | null;
    failure_occurred_at: string | null;
}

export interface PaginatedResponse<T> {
    items: T[];
    total: number;
    page: number;
    page_size: number;
    total_pages: number;
}


export class ApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "ApiError";
        this.status = status;
    }
}

async function apiResponse(endpoint: string, options?: RequestInit): Promise<Response> {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, options);

    if (!response.ok) {
        const errorData = await response.json().catch(() => null);

        throw new ApiError(
            typeof errorData?.detail === "string" ? errorData.detail : `API request failed: ${response.status}`,
            response.status
        );
    }

    return response;
}

async function apiRequest<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const response = await apiResponse(endpoint, options);
    return response.json() as Promise<T>;
}


export function getDashboardSummary(signal?: AbortSignal) {
    return apiRequest<DashboardSummary>("/api/v1/dashboard/summary", { signal });
}

// Fetch assets
export function getAssets({ search = "", page = 1, signal }: {
    search?: string;
    page?: number;
    signal?: AbortSignal;
} = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: "100" });
    if (search) {
        params.set("search", search);
    }
    return apiRequest<PaginatedResponse<Asset>>(`/api/v1/assets/?${params}`, { signal });
}


function writeAsset(endpoint: string, method: "POST" | "PUT", data: AssetInput) {
    return apiRequest<Asset>(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
    });
}

export function createAsset(data: AssetInput) {
    return writeAsset("/api/v1/assets/", "POST", data);
}

export function updateAsset(id: number, data: AssetInput) {
    return writeAsset(`/api/v1/assets/${id}`, "PUT", data);
}

export async function deleteAsset(id: number) {
    await apiResponse(`/api/v1/assets/${id}`, { method: "DELETE" });
}

// Fetch alerts
export function getAlerts({ assetId, status, page = 1, pageSize = 100, signal }: {
    assetId?: number;
    status?: AlertStatus;
    page?: number;
    pageSize?: number;
    signal?: AbortSignal;
} = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (assetId !== undefined) {
        params.set("asset_id", String(assetId));
    }
    if (status) {
        params.set("status", status);
    }
    return apiRequest<PaginatedResponse<Alert>>(`/api/v1/alerts/?${params}`, { signal });
}

export function updateAlertStatus(id: number, status: AlertStatus) {
    return apiRequest<Alert>(`/api/v1/alerts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
    });
}

export function getRecentMeasurements(assetId: number, signal: AbortSignal, pageSize = 10) {
    return apiRequest<PaginatedResponse<SensorMeasurement>>(
        `/api/v1/assets/${assetId}/measurements/?page=1&page_size=${pageSize}`,
        { signal }
    );
}


export interface MaintenanceHistoryEntry {
    work_order: WorkOrder & { completed_at: string };
    measurement_before: SensorMeasurement | null;
    measurement_after: SensorMeasurement | null;
}

export type MaintenanceHistoryResponse = PaginatedResponse<MaintenanceHistoryEntry> & {
    measurement_window_hours: number;
};

export function getMaintenanceHistory(assetId: number, page: number, signal: AbortSignal) {
    return apiRequest<MaintenanceHistoryResponse>(
        `/api/v1/assets/${assetId}/maintenance-history/?page=${page}`,
        { signal }
    );
}

// Fetch work orders
export async function getWorkOrders({ assetId, alertIds, page = 1, pageSize = 100, signal }: {
    assetId?: number;
    alertIds?: number[];
    page?: number;
    pageSize?: number;
    signal?: AbortSignal;
} = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (assetId !== undefined) {
        params.set("asset_id", String(assetId));
    }
    for (const id of alertIds ?? []) {
        params.append("alert_id", String(id));
    }
    return apiRequest<PaginatedResponse<WorkOrder>>(`/api/v1/work-orders/?${params}`, { signal });
}
export function createWorkOrder(data: {
    asset_id: number;
    alert_id: number;
    title: string;
    description: string;
    priority: WorkOrderPriority;
}) {
    return apiRequest<WorkOrder>("/api/v1/work-orders/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
    });
}

export function updateWorkOrder(id: number, changes: {
    status: WorkOrderStatus;
    diagnosis?: string | null;
    intervention?: string | null;
    outcome?: WorkOrderOutcome | null;
    failure_occurred_at?: string | null;
}) {
    return apiRequest<WorkOrder>(`/api/v1/work-orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
    });
}
