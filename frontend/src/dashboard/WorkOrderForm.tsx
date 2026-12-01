import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, createWorkOrder, updateWorkOrder, workOrderPriorities, workOrderStatuses } from "../services/api";
import type { Alert, WorkOrder } from "../services/api";
import { formatDateTime, formatStatus } from "./display";

type WorkOrderFormProps = (
  | { order: WorkOrder; alert?: never }
  | { alert: Alert; order?: never }
) & {
  onSaved: (order: WorkOrder, created: boolean) => void;
  onCreateConflict?: () => void;
};

export function WorkOrderForm({ alert, order, onSaved, onCreateConflict }: WorkOrderFormProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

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
    if (order && (!status || (
      status === order.status && diagnosis === order.diagnosis && intervention === order.intervention
    ))) {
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
        });
        onSaved(updatedOrder, false);
      } else if (alert && priority) {
        const createdOrder = await createWorkOrder({
          asset_id: alert.asset_id,
          alert_id: alert.id,
          title,
          description,
          priority,
        });
        onSaved(createdOrder, true);
      }
      setSaved(true);
    } catch (err) {
      if (alert && onCreateConflict && err instanceof ApiError && err.status === 409) {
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
                <input name="title" required minLength={3} maxLength={150} />
              </label>
              <label>
                Description
                <textarea name="description" rows={3} required />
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
