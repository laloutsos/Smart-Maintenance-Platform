import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, createWorkOrder, updateWorkOrder, workOrderOutcomes, workOrderPriorities, workOrderStatuses } from "../services/api";
import type { Alert, WorkOrder, WorkOrderOutcome } from "../services/api";
import { formatDateTime, formatStatus } from "./display";

function localDateTime(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function savedFailureInput(value?: string | null): string {
  return value ? localDateTime(new Date(value)) : "";
}

type WorkOrderFormProps = (
  | { order: WorkOrder; alert?: never; warning?: never }
  | { alert: Alert; order?: never; warning?: never }
  | { warning: { assetId: number; id: number }; order?: never; alert?: never }
) & {
  onSaved: (order: WorkOrder, created: boolean) => void;
  onCreateConflict?: () => void;
};

export function WorkOrderForm({ alert, warning, order, onSaved, onCreateConflict }: WorkOrderFormProps) {
  const source = alert
    ? { asset_id: alert.asset_id, alert_id: alert.id }
    : warning ? { asset_id: warning.assetId, prediction_warning_id: warning.id } : undefined;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [outcome, setOutcome] = useState<WorkOrderOutcome | "">(order?.outcome ?? "");
  const [failureTime, setFailureTime] = useState(savedFailureInput(order?.failure_occurred_at));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) {
      return;
    }

    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const priority = workOrderPriorities.find((value) => value === form.get("priority"));
    const status = workOrderStatuses.find((value) => value === form.get("status"));
    const diagnosis = String(form.get("diagnosis") ?? "").trim() || null;
    const intervention = String(form.get("intervention") ?? "").trim() || null;

    if (!order && (title.length < 3 || !description || !priority)) {
      setError("Enter a title of at least three characters, a description and a priority.");
      return;
    }
    const selectedOutcome = outcome || null;
    const outcomeChanged = selectedOutcome !== (order?.outcome ?? null);
    const effectiveFailureTime = outcome === "confirmed_failure" ? failureTime : "";
    const failureTimeChanged = effectiveFailureTime !== savedFailureInput(order?.failure_occurred_at);

    if (order && (!status || (
      status === order.status && diagnosis === order.diagnosis && intervention === order.intervention
      && !outcomeChanged && !failureTimeChanged
    ))) {
      return;
    }

    const failureDate = failureTimeChanged && effectiveFailureTime ? new Date(effectiveFailureTime) : null;
    if (failureDate && (Number.isNaN(failureDate.getTime()) || localDateTime(failureDate) !== effectiveFailureTime)) {
      setError("Enter a valid local failure date and time.");
      return;
    }

    setSaved(false);
    setSaving(true);
    setError("");
    try {
      if (order && status) {
        const updatedOrder = await updateWorkOrder(order.id, {
          status,
          diagnosis: diagnosis === order.diagnosis ? undefined : diagnosis,
          intervention: intervention === order.intervention ? undefined : intervention,
          outcome: outcomeChanged ? selectedOutcome : undefined,
          failure_occurred_at: failureTimeChanged ? failureDate?.toISOString() ?? null : undefined,
        });
        setOutcome(updatedOrder.outcome ?? "");
        setFailureTime(savedFailureInput(updatedOrder.failure_occurred_at));
        onSaved(updatedOrder, false);
      } else if (source && priority) {
        const createdOrder = await createWorkOrder({ ...source, title, description, priority });
        onSaved(createdOrder, true);
      }
      setSaved(true);
    } catch (err) {
      if ((alert || warning) && onCreateConflict && err instanceof ApiError && err.status === 409) {
        onCreateConflict();
      } else {
        setError(err instanceof Error ? err.message : "Could not save work order.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {order && (
        <>
          <p>{order.description}</p>
          <p>Priority: {formatStatus(order.priority)}</p>
          {order.completed_at && <p>Completed: {formatDateTime(order.completed_at)}</p>}
        </>
      )}
      <form className="work-order-form" onSubmit={save} onChange={() => {
        setSaved(false);
        setError("");
      }} key={order?.id ?? "new"}>
        <fieldset disabled={saving}>
          {order ? (
            <>
              <label>
                Status
                <select name="status" key={order.status} defaultValue={order.status}>
                  {workOrderStatuses.map((status) => (
                    <option key={status} value={status}>{formatStatus(status)}</option>
                  ))}
                </select>
              </label>
              <label>
                Maintenance outcome (optional)
                <select
                  name="outcome"
                  value={outcome}
                  onChange={(event) => setOutcome(event.target.value as WorkOrderOutcome | "")}
                >
                  <option value="">Not recorded</option>
                  {Object.entries(workOrderOutcomes).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              {outcome === "confirmed_failure" && (
                <label>
                  Failure date and time (local, optional)
                  <input
                    type="datetime-local"
                    name="failure_occurred_at"
                    value={failureTime}
                    onChange={(event) => setFailureTime(event.target.value)}
                  />
                </label>
              )}
              <label>
                Diagnosis (optional)
                <textarea name="diagnosis" rows={3} maxLength={4000} defaultValue={order.diagnosis ?? ""} />
              </label>
              <label>
                Work performed (optional)
                <textarea name="intervention" rows={3} maxLength={4000} defaultValue={order.intervention ?? ""} />
              </label>
            </>
          ) : (
            <>
              <label>
                Title
                <input name="title" required minLength={3} maxLength={150} defaultValue={warning ? "Inspect pump after ML warning" : undefined} />
              </label>
              <label>
                Description
                <textarea name="description" rows={3} required defaultValue={warning ? "Inspect the pump and record the findings and work performed." : undefined} />
              </label>
              <label>
                Priority
                <select name="priority" defaultValue="medium">
                  {workOrderPriorities.map((priority) => (
                    <option key={priority} value={priority}>{priority}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button type="submit" className="button button-primary">{saving ? "Saving..." : order ? "Save changes" : "Create work order"}</button>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">Work order saved.</p>}
      </form>
    </>
  );
}
