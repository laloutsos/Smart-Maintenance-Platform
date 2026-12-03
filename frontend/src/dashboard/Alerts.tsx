import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { alertStatuses, getAlerts, getWorkOrders, updateAlertStatus } from "../services/api";
import type { Alert, Asset, WorkOrder } from "../services/api";
import { DetailsDialog } from "./DetailsDialog";
import { formatDateTime, formatStatus, getAssetName, getPriorityClass } from "./display";
import { dashboardHref } from "./navigation";
import { PaginatedDashboardList } from "./PaginatedDashboardList";
import { WorkOrderForm } from "./WorkOrderForm";

function AlertStatusForm({ alert, onSaved }: { alert: Alert; onSaved: (alert: Alert) => void }) {
  const [status, setStatus] = useState(alert.status);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = alertStatuses.find((value) => value === status);
    if (!next || next === alert.status || saving) {
      return;
    }
    setSaving(true);
    setFeedback(undefined);
    try {
      const updated = await updateAlertStatus(alert.id, next);
      setStatus(updated.status);
      onSaved(updated);
      setFeedback({ message: "Alert status saved." });
    } catch (error) {
      setFeedback({ error: true, message: error instanceof Error ? error.message : "Could not save alert status." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="alert-status-form" onSubmit={save}>
      <div className="alert-status-controls">
        <label className="alert-status-field">
          Alert status
          <select
            name="alertStatus"
            value={status}
            disabled={saving}
            onChange={(event) => {
              setStatus(event.target.value);
              setFeedback(undefined);
            }}
          >
            {!alertStatuses.some((value) => value === status) && <option value={status}>{formatStatus(status)}</option>}
            {alertStatuses.map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}
          </select>
        </label>
        <button type="submit" className="button button-primary" disabled={saving || status === alert.status}>
          {saving ? "Saving..." : "Save alert status"}
        </button>
      </div>
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
    </form>
  );
}

function AlertDetails({ alert, assetName, onDismiss, onOrderSaved, onAlertSaved }: {
  alert: Alert;
  assetName: string;
  onDismiss: () => void;
  onOrderSaved: () => void;
  onAlertSaved: (alert: Alert) => void;
}) {
  const [lookup, setLookup] = useState<{ order: WorkOrder | null } | { failed: true }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function findLinkedOrder() {
      try {
        const { items } = await getWorkOrders({
          assetId: alert.asset_id, alertIds: [alert.id], pageSize: 1, signal,
        });
        if (!signal.aborted) {
          setLookup({ order: items[0] ?? null });
        }
      } catch {
        if (!signal.aborted) {
          setLookup({ failed: true });
        }
      }
    }

    void findLinkedOrder();
    return () => controller.abort();
  }, [alert.asset_id, alert.id, attempt]);

  function reloadOrder() {
    setLookup(undefined);
    setAttempt((value) => value + 1);
  }

  function saveOrder(order: WorkOrder) {
    setLookup({ order });
    onOrderSaved();
  }

  return (
    <DetailsDialog
      title={alert.message}
      subtitle={<>Alert #{alert.id} &middot; {assetName}</>}
      onDismiss={onDismiss}
    >
      <dl className="alert-facts">
        <dt>Reading</dt>
        <dd>{alert.sensor} {alert.value} (threshold {alert.threshold})</dd>
        <dt>Detected</dt>
        <dd>{formatDateTime(alert.detected_at)}</dd>
        <dt>Last seen</dt>
        <dd>{formatDateTime(alert.last_seen_at)}</dd>
        <dt>Occurrences</dt>
        <dd>{alert.occurrence_count}</dd>
      </dl>
      <AlertStatusForm alert={alert} onSaved={onAlertSaved} />
      <section className="alert-order" aria-labelledby="alert-order-title">
        <h4 id="alert-order-title">Work order</h4>
        {!lookup && <p role="status">Looking for a linked work order...</p>}
        {lookup && "failed" in lookup && (
          <div className="detail-state">
            <p role="alert">Could not look up the linked work order.</p>
            <button type="button" className="button" onClick={reloadOrder}>Try again</button>
          </div>
        )}
        {lookup && "order" in lookup && (
          lookup.order ? (
            <>
              <h5>WO-{lookup.order.id} &middot; {lookup.order.title}</h5>
              <WorkOrderForm order={lookup.order} onSaved={saveOrder} />
            </>
          ) : (
            <>
              <p>No linked work order. Add one below.</p>
              <WorkOrderForm alert={alert} onSaved={saveOrder} onCreateConflict={reloadOrder} />
            </>
          )
        )}
      </section>
    </DetailsDialog>
  );
}

export function Alerts({ assets, status, revision, onOrderSaved, onAlertSaved }: {
  assets: Asset[];
  status: string | null;
  revision: number;
  onOrderSaved: () => void;
  onAlertSaved: () => void;
}) {
  const [selected, setSelected] = useState<Alert>();
  const activeOnly = status === "active";
  const statusFilter = alertStatuses.find((value) => value === status);
  const loadPage = useCallback((options: { page: number; pageSize: number; signal: AbortSignal }) => (
    getAlerts({ ...options, status: statusFilter, activeOnly })
  ), [statusFilter, activeOnly]);
  const trigger = useRef<HTMLButtonElement>(null);

  function dismiss() {
    setSelected(undefined);
    if (trigger.current?.isConnected) {
      trigger.current.focus();
    } else {
      document.getElementById("alert-status-filter")?.focus();
    }
  }

  function saveAlert(alert: Alert) {
    setSelected((previous) => previous?.id === alert.id ? alert : previous);
    onAlertSaved();
  }

  return (
    <>
      <label className="alert-status-field alert-status-filter">
        Filter by alert status
        <select
          id="alert-status-filter"
          value={activeOnly ? "active" : statusFilter ?? ""}
          onChange={(event) => { window.location.hash = dashboardHref("alerts", { status: event.currentTarget.value }); }}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          {alertStatuses.map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
        </select>
      </label>
      <PaginatedDashboardList
        key={activeOnly ? "active" : statusFilter ?? "all"}
        title="Reported alerts"
        itemLabel="alerts"
        emptyMessage={activeOnly || statusFilter ? "No alerts match this status." : "No alerts found."}
        loadPage={loadPage}
        revision={revision}
        renderItem={(alert) => {
          const assetName = getAssetName(assets, alert.asset_id);
          return (
            <>
              <div className="alert-symbol"><AlertTriangle size={17} aria-hidden="true" /></div>
              <div className="compact-main">
                <button
                  type="button"
                  className="asset-details-trigger record-trigger alert-details-trigger"
                  aria-haspopup="dialog"
                  aria-label={`Open alert ${alert.id} for ${assetName}`}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setSelected(alert);
                  }}
                >
                  {assetName}
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                <span>{alert.sensor}: {alert.value}</span>
                <span>Occurrences: {alert.occurrence_count}</span>
              </div>
              <div className="compact-side">
                <span className={`severity ${getPriorityClass(alert.severity)}`}>{alert.severity}</span>
                <small><strong>{formatStatus(alert.status)}</strong></small>
                <small>{formatDateTime(alert.detected_at)}</small>
              </div>
            </>
          );
        }}
      />
      {selected && (
        <AlertDetails
          key={selected.id}
          alert={selected}
          assetName={getAssetName(assets, selected.asset_id)}
          onDismiss={dismiss}
          onOrderSaved={onOrderSaved}
          onAlertSaved={saveAlert}
        />
      )}
    </>
  );
}
