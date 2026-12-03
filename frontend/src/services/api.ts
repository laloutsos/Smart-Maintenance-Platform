const API_BASE_URL =
    import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export interface Asset {
    id: number;
    name: string;
    asset_type: string;
    location: string;
    status: string;
}

export interface TelemetryStatus {
    status: "recent" | "stale" | "no_readings";
    last_measured_at: string | null;
}

export interface AssetWithTelemetry extends Asset {
    telemetry: TelemetryStatus;
}

export type FailurePrediction =
    | {
        status: "ready";
        model: string;
        horizon_minutes: number;
        measured_at: string;
        forecast_until: string;
        score: number;
        threshold: number;
        elevated: boolean;
    }
    | { status: "unsupported_asset" | "model_unavailable" | "insufficient_history" | "stale" };

export function getFailurePrediction(assetId: number, signal: AbortSignal) {
    return apiRequest<FailurePrediction>(`/api/v1/assets/${assetId}/failure-prediction`, { signal, cache: "no-store" });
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

export type WarningReportFilter = WorkOrderOutcome | "pending";

export interface WarningReportItem {
    id: number;
    asset_id: number;
    asset_name: string;
    occurred_at: string;
    forecast_until: string;
    score: number;
    threshold: number;
    model_version: string;
    work_order_id: number | null;
    outcome: WorkOrderOutcome | null;
    failure_occurred_at: string | null;
    warning_lead_minutes: number | null;
}

export type WarningReport = PaginatedResponse<WarningReportItem> & {
    summary: {
        total_warnings: number;
        outcomes_pending: number;
        failures_in_forecast: number;
        median_warning_minutes: number | null;
    };
};

export function getWarningReport({ page, pageSize, signal, outcome }: PageRequest & { outcome?: WarningReportFilter }) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (outcome) {
        params.set("outcome", outcome);
    }
    return apiRequest<WarningReport>(`/api/v1/dashboard/ml-report?${params}`, { signal, cache: "no-store" });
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
    prediction_warning_id: number | null;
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

export interface TimelineEvent {
    id: string;
    event_type: "alert_detected" | "confirmed_failure" | "maintenance_completed" | "prediction_warning";
    occurred_at: string;
    title: string;
    alert_id: number | null;
    work_order_id: number | null;
    prediction_warning: {
        id: number;
        measured_at: string;
        forecast_until: string;
        score: number;
        threshold: number;
        model_version: string;
        warning_lead_minutes: number | null;
    } | null;
}

type PageRequest = {
    page: number;
    pageSize: number;
    signal: AbortSignal;
};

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
export function getAssets({ search = "", operationalOnly, page = 1, pageSize = 100, signal }: {
    search?: string;
    operationalOnly?: boolean;
    page?: number;
    pageSize?: number;
    signal?: AbortSignal;
} = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (operationalOnly) {
        params.set("operational_only", "true");
    }
    if (search) {
        params.set("search", search);
    }
    return apiRequest<PaginatedResponse<AssetWithTelemetry>>(`/api/v1/assets/?${params}`, { signal, cache: "no-store" });
}

export function getAsset(id: number, signal: AbortSignal) {
    return apiRequest<AssetWithTelemetry>(`/api/v1/assets/${id}`, { signal, cache: "no-store" });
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
export function getAlerts({ assetId, status, activeOnly, page = 1, pageSize = 100, signal }: {
    assetId?: number;
    status?: AlertStatus;
    activeOnly?: boolean;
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
    if (activeOnly) {
        params.set("active_only", "true");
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

export function getMeasurements(assetId: number, { page = 1, pageSize, startAt, endAt, order, signal }: Omit<PageRequest, "page"> & {
    page?: number;
    startAt?: string;
    endAt?: string;
    order?: "asc" | "desc";
}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (startAt) {
        params.set("start_at", startAt);
    }
    if (endAt) {
        params.set("end_at", endAt);
    }
    if (order) {
        params.set("order", order);
    }

    return apiRequest<PaginatedResponse<SensorMeasurement>>(`/api/v1/assets/${assetId}/measurements/?${params}`, { signal });
}

export function getRecentMeasurements(assetId: number, signal: AbortSignal, pageSize = 10) {
    return getMeasurements(assetId, { pageSize, signal });
}

export function getAssetTimeline(assetId: number, { page, pageSize, signal, eventType, warningId }: PageRequest & {
    eventType?: TimelineEvent["event_type"];
    warningId?: number;
}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (eventType) {
        params.set("event_type", eventType);
    }
    if (warningId !== undefined) {
        params.set("warning_id", String(warningId));
    }
    return apiRequest<PaginatedResponse<TimelineEvent>>(`/api/v1/assets/${assetId}/timeline/?${params}`, { signal });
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
export async function getWorkOrders({ assetId, alertIds, predictionWarningId, status, openOnly, page = 1, pageSize = 100, signal }: {
    assetId?: number;
    alertIds?: number[];
    predictionWarningId?: number;
    status?: WorkOrderStatus;
    openOnly?: boolean;
    page?: number;
    pageSize?: number;
    signal?: AbortSignal;
} = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (assetId !== undefined) {
        params.set("asset_id", String(assetId));
    }
    if (predictionWarningId !== undefined) {
        params.set("prediction_warning_id", String(predictionWarningId));
    }
    for (const id of alertIds ?? []) {
        params.append("alert_id", String(id));
    }
    if (status) {
        params.set("status", status);
    }
    if (openOnly) {
        params.set("open_only", "true");
    }
    return apiRequest<PaginatedResponse<WorkOrder>>(`/api/v1/work-orders/?${params}`, { signal });
}
export function createWorkOrder(data: {
    asset_id: number;
    alert_id?: number;
    prediction_warning_id?: number;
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
