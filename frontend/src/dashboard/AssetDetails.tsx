import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Pencil, Trash2, X } from "lucide-react";
import { ApiError, deleteAsset, getAlerts, getRecentMeasurements, getWorkOrders } from "../services/api";
import type { Alert, Asset, PaginatedResponse, SensorMeasurement, WorkOrder } from "../services/api";
import { AlertWorkOrder } from "./AlertWorkOrder";
import { AssetForm } from "./AssetForm";
import { MaintenanceHistory } from "./MaintenanceHistory";
import { formatDateTime, formatStatus, getAssetStatusClass, getPriorityClass } from "./display";

const detailTabs = [
  { id: "readings", label: "Readings" },
  { id: "alerts", label: "Alerts & work orders" },
  { id: "history", label: "History" },
];

type AssetHistory = {
  measurements: PromiseSettledResult<PaginatedResponse<SensorMeasurement>>;
  alerts: PromiseSettledResult<PaginatedResponse<Alert>>;
  workOrders: PromiseSettledResult<WorkOrder[]>;
};

export function AssetDetails({ asset, onDismiss, onOrderSaved, onViewTelemetry, onAssetSaved, onAssetDeleted }: {
  asset: Asset;
  onDismiss: () => void;
  onOrderSaved: (order: WorkOrder, created: boolean) => void;
  onViewTelemetry: (asset: Asset) => void;
  onAssetSaved: (asset: Asset) => void;
  onAssetDeleted: (asset: Asset) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const deletePrompt = useRef<HTMLDivElement>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [assetSaved, setAssetSaved] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [history, setHistory] = useState<AssetHistory>();
  const [attempt, setAttempt] = useState(0);
  const [maintenanceRevision, setMaintenanceRevision] = useState(0);
  const [savedOrders, setSavedOrders] = useState<Record<number, WorkOrder>>({});

  function selectTab(index: number) {
    setActiveTab(index);
    bodyRef.current?.scrollTo(0, 0);
  }

  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    const last = detailTabs.length - 1;
    const destinations: Partial<Record<string, number>> = {
      ArrowLeft: activeTab === 0 ? last : activeTab - 1,
      ArrowRight: activeTab === last ? 0 : activeTab + 1,
      Home: 0,
      End: last,
    };
    const next = destinations[event.key];

    if (next !== undefined) {
      event.preventDefault();
      selectTab(next);
      event.currentTarget.querySelector<HTMLButtonElement>(`#detail-tab-${detailTabs[next].id}`)?.focus();
    }
  }

  function dismiss() {
    dialogRef.current?.close();
    onDismiss();
  }

  function toggleEdit() {
    setEditing(!editing);
    setConfirmingDelete(false);
    setDeleteError("");
    setAssetSaved(false);
    bodyRef.current?.scrollTo(0, 0);
  }

  function saveAsset(updated: Asset) {
    onAssetSaved(updated);
    setEditing(false);
    setAssetSaved(true);
    editButton.current?.focus();
  }

  useEffect(() => {
    if (confirmingDelete) {
      deletePrompt.current?.querySelector("button")?.focus();
    }
  }, [confirmingDelete]);

  async function confirmDelete() {
    if (deleting) {
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteAsset(asset.id);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleteError(error instanceof Error ? error.message : "Could not delete the asset.");
        return;
      }
    } finally {
      setDeleting(false);
    }

    dialogRef.current?.close();
    onAssetDeleted(asset);
  }

  function retry() {
    setHistory(undefined);
    setAttempt((value) => value + 1);
  }

  function saveOrder(order: WorkOrder, created: boolean) {
    if (order.alert_id !== null) {
      const alertId = order.alert_id;
      setSavedOrders((previous) => ({ ...previous, [alertId]: order }));
    }
    if (!created) {
      setMaintenanceRevision((revision) => revision + 1);
    }
    onOrderSaved(order, created);
  }

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadHistory() {
      const recentAlerts = getAlerts({ assetId: asset.id, pageSize: 10, signal });
      const linkedOrders = recentAlerts.then(async ({ items }) => {
        if (items.length === 0) {
          return [];
        }
        const alertIds = items.map((alert) => alert.id);
        const orders = await getWorkOrders({ assetId: asset.id, alertIds, signal });
        return orders.items;
      });
      const [measurements, alerts, workOrders] = await Promise.allSettled([
        getRecentMeasurements(asset.id, signal),
        recentAlerts,
        linkedOrders,
      ]);
      if (!signal.aborted) {
        setHistory({ measurements, alerts, workOrders });
      }
    }

    void loadHistory();
    return () => controller.abort();
  }, [asset.id, attempt]);

  const measurements = history?.measurements;
  const alerts = history?.alerts;
  const workOrders = history?.workOrders;
  const ordersByAlert = new Map(
    workOrders?.status === "fulfilled"
      ? workOrders.value.map((order) => [order.alert_id, order])
      : []
  );

  return (
    <dialog
      className="panel details-dialog asset-details"
      ref={dialogRef}
      aria-labelledby="asset-details-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!deleting) {
          dismiss();
        }
      }}
    >
      <div className="panel-header details-dialog-header">
        <div>
          <h3 id="asset-details-title">{asset.name}</h3>
          <p>#{asset.id} &middot; {asset.asset_type} &middot; {asset.location}</p>
          <span className={`status-pill ${getAssetStatusClass(asset.status)}`}>
            {formatStatus(asset.status)}
          </span>
        </div>
        <div className="asset-header-actions">
          <button type="button" ref={editButton} className="button" onClick={toggleEdit} disabled={deleting}>
            <Pencil size={15} aria-hidden="true" />
            {editing ? "Cancel edit" : "Edit asset"}
          </button>
          <button type="button" className="button" onClick={dismiss} disabled={deleting}>
            <X size={16} aria-hidden="true" />
            Close
          </button>
        </div>
      </div>

      <div className="asset-detail-tabs" hidden={editing} role="tablist" aria-label="Asset details" onKeyDown={navigateTabs}>
        {detailTabs.map(({ id, label }, index) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`detail-tab-${id}`}
            aria-controls={`detail-panel-${id}`}
            aria-selected={activeTab === index}
            tabIndex={activeTab === index ? 0 : -1}
            onClick={() => selectTab(index)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="details-dialog-body" ref={bodyRef}>
        {assetSaved && <p className="asset-save-status" role="status">Asset updated.</p>}
        {editing && (confirmingDelete ? (
          <div className="asset-delete-confirmation" ref={deletePrompt}>
            <h4>Delete {asset.name}?</h4>
            <p>This permanently removes the asset. Assets with measurements, alerts, or work orders are kept for their history.</p>
            <div className="asset-delete-actions">
              <button type="button" className="button" disabled={deleting} onClick={() => {
                setConfirmingDelete(false);
                setDeleteError("");
                editButton.current?.focus();
              }}>
                Cancel
              </button>
              <button type="button" className="button button-danger" disabled={deleting} onClick={confirmDelete}>
                {deleting ? "Deleting..." : "Delete asset"}
              </button>
            </div>
            {deleteError && <p role="alert">{deleteError}</p>}
          </div>
        ) : (
          <>
            <AssetForm asset={asset} onSaved={saveAsset} />
            <button type="button" className="button asset-delete-trigger" onClick={() => setConfirmingDelete(true)}>
              <Trash2 size={16} aria-hidden="true" />
              Delete asset
            </button>
          </>
        ))}
        <section role="tabpanel" id="detail-panel-readings" aria-labelledby="detail-tab-readings" tabIndex={0} hidden={editing || activeTab !== 0}>
          <div className="telemetry-readings-heading">
            <h4>Recent measurements</h4>
            <a className="button" href="#analytics" onClick={() => {
              onViewTelemetry(asset);
              dismiss();
            }}>
              View temperature chart
            </a>
          </div>
          {!history && <p role="status">Loading measurements...</p>}
          {measurements?.status === "rejected" && (
            <div className="detail-state">
              <p role="alert">Could not load measurements.</p>
              <button type="button" className="button" onClick={retry}>Try again</button>
            </div>
          )}
          {measurements?.status === "fulfilled" && (
            measurements.value.items.length > 0 ? (
              <div className="table-wrapper readings-table" tabIndex={0} role="region" aria-label="Recent measurements table">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Measured at</th>
                      <th scope="col">Temperature (&deg;C)</th>
                      <th scope="col">Vibration (mm/s)</th>
                      <th scope="col">Power (kW)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {measurements.value.items.map((measurement) => (
                      <tr key={measurement.id}>
                        <td>{formatDateTime(measurement.measured_at)}</td>
                        <td>{measurement.temperature_c}</td>
                        <td>{measurement.vibration_mm_s}</td>
                        <td>{measurement.power_kw}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p>No measurements recorded.</p>
          )}
        </section>

        <section role="tabpanel" id="detail-panel-alerts" aria-labelledby="detail-tab-alerts" tabIndex={0} hidden={editing || activeTab !== 1}>
          <h4>Recent alerts</h4>
          {!history && <p role="status">Loading alerts and work orders...</p>}
          {(alerts?.status === "rejected" || workOrders?.status === "rejected") && (
            <div className="detail-state">
              <p role="alert">{alerts?.status === "rejected" ? "Could not load alerts." : "Could not load linked work orders."}</p>
              <button type="button" className="button" onClick={retry}>Try again</button>
            </div>
          )}
          {alerts?.status === "fulfilled" && (
            alerts.value.items.length > 0 ? (
              <ul className="compact-list asset-alerts">
                {alerts.value.items.map((alert) => {
                  const order = savedOrders[alert.id] ?? ordersByAlert.get(alert.id);
                  return (
                    <li className="compact-row" key={alert.id}>
                      <div className="compact-main">
                        <strong>{alert.message}</strong>
                        <span>{formatDateTime(alert.detected_at)} &middot; {formatStatus(alert.status)}</span>
                        {workOrders?.status === "fulfilled" && (
                          <AlertWorkOrder alert={alert} order={order} onSaved={saveOrder} />
                        )}
                      </div>
                      <span className={`severity ${getPriorityClass(alert.severity)}`}>
                        {alert.severity}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <p>No alerts recorded.</p>
          )}
        </section>
        <div role="tabpanel" id="detail-panel-history" aria-labelledby="detail-tab-history" tabIndex={0} hidden={editing || activeTab !== 2}>
          <MaintenanceHistory assetId={asset.id} revision={maintenanceRevision} />
        </div>
      </div>
    </dialog>
  );
}
