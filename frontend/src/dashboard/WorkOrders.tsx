import { useCallback, useRef, useState } from "react";
import { ChevronRight, ClipboardList } from "lucide-react";
import { getWorkOrders, workOrderStatuses } from "../services/api";
import type { Asset, WorkOrder } from "../services/api";
import { formatStatus, getAssetName, getPriorityClass } from "./display";
import { DetailsDialog } from "./DetailsDialog";
import { dashboardHref } from "./navigation";
import { PaginatedDashboardList } from "./PaginatedDashboardList";
import { WorkOrderForm } from "./WorkOrderForm";

export function WorkOrders({ assets, status, revision, onOrderSaved }: {
  assets: Asset[];
  status: string | null;
  revision: number;
  onOrderSaved: () => void;
}) {
  const [selected, setSelected] = useState<WorkOrder>();
  const trigger = useRef<HTMLButtonElement>(null);
  const openOnly = status === "active";
  const statusFilter = workOrderStatuses.find((value) => value === status);
  const loadPage = useCallback((options: { page: number; pageSize: number; signal: AbortSignal }) => (
    getWorkOrders({ ...options, status: statusFilter, openOnly })
  ), [statusFilter, openOnly]);

  function saveOrder(order: WorkOrder) {
    setSelected((previous) => previous?.id === order.id ? order : previous);
    onOrderSaved();
  }

  function dismissOrder() {
    setSelected(undefined);
    if (trigger.current?.isConnected) {
      trigger.current.focus();
    } else {
      document.getElementById("dashboard-page-title")?.focus();
    }
  }

  return (
    <>
      <label className="alert-status-field alert-status-filter">
        Filter by work order status
        <select
          value={openOnly ? "active" : statusFilter ?? ""}
          onChange={(event) => { window.location.hash = dashboardHref("work-orders", { status: event.currentTarget.value }); }}
        >
          <option value="">All statuses</option>
          <option value="active">Open or in progress</option>
          {workOrderStatuses.map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}
        </select>
      </label>
      <PaginatedDashboardList
        key={openOnly ? "active" : statusFilter ?? "all"}
        title="Maintenance tasks"
        itemLabel="work orders"
        emptyMessage={openOnly || statusFilter ? "No work orders match this status." : "No work orders found."}
        loadPage={loadPage}
        revision={revision}
        renderItem={(order) => (
          <>
            <div className="work-icon"><ClipboardList size={18} aria-hidden="true" /></div>
            <div className="compact-main">
              <button
                type="button"
                className="asset-details-trigger record-trigger work-order-trigger"
                aria-haspopup="dialog"
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  setSelected(order);
                }}
              >
                {order.title}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <span>WO-{order.id} &middot; {getAssetName(assets, order.asset_id)}</span>
            </div>
            <div className="compact-side">
              <span className={`severity ${getPriorityClass(order.priority)}`}>{order.priority}</span>
              <small>{formatStatus(order.status)}</small>
            </div>
          </>
        )}
      />
      {selected && (
        <DetailsDialog
          key={selected.id}
          title={selected.title}
          subtitle={<>WO-{selected.id} &middot; {getAssetName(assets, selected.asset_id)}</>}
          onDismiss={dismissOrder}
        >
          <WorkOrderForm order={selected} onSaved={saveOrder} />
        </DetailsDialog>
      )}
    </>
  );
}
