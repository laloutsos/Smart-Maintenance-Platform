import { useEffect, useState } from "react";
import { getWorkOrders } from "../services/api";
import type { TimelineEvent, WorkOrder } from "../services/api";
import { DetailsDialog } from "./DetailsDialog";
import { formatDateTime } from "./display";
import { WorkOrderForm } from "./WorkOrderForm";

type WarningDetails = Pick<NonNullable<TimelineEvent["prediction_warning"]>,
  "id" | "score" | "threshold" | "forecast_until" | "model_version"
>;

export function PredictionWarningReview({ assetId, assetName, occurredAt, warning, onOrderSaved, onDismiss }: {
  assetId: number;
  assetName?: string;
  occurredAt: string;
  warning: WarningDetails;
  onOrderSaved: () => void;
  onDismiss: () => void;
}) {
  const [result, setResult] = useState<{ order?: WorkOrder; failed?: boolean }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadOrder() {
      try {
        const response = await getWorkOrders({ predictionWarningId: warning.id, pageSize: 1, signal });
        if (!signal.aborted) {
          setResult({ order: response.items[0] });
        }
      } catch {
        if (!signal.aborted) {
          setResult({ failed: true });
        }
      }
    }

    void loadOrder();
    return () => controller.abort();
  }, [warning.id, attempt]);

  function reload() {
    setResult(undefined);
    setAttempt((previous) => previous + 1);
  }

  function saveOrder(order: WorkOrder) {
    setResult({ order });
    onOrderSaved();
  }

  return (
    <DetailsDialog
      title="Review ML warning"
      subtitle={<>{assetName && <>{assetName} &middot; </>}{formatDateTime(occurredAt)}</>}
      onDismiss={onDismiss}
    >
      <div className="prediction-details warning-details">
        <span>Model score {warning.score.toFixed(3)} &middot; Threshold {warning.threshold.toFixed(2)}</span>
        <span>Forecast through <time dateTime={warning.forecast_until}>{formatDateTime(warning.forecast_until)}</time></span>
        <span>Model version <code>{warning.model_version.slice(0, 12)}</code></span>
      </div>
      {result ? (
        result.failed ? (
          <div className="detail-state">
            <p role="alert">Could not load the linked work order.</p>
            <button type="button" className="button" onClick={reload}>Try again</button>
          </div>
        ) : (
          <>
            {result.order && <h4>WO-{result.order.id} &middot; {result.order.title}</h4>}
            {result.order
              ? <WorkOrderForm order={result.order} onSaved={saveOrder} />
              : <WorkOrderForm warning={{ assetId, id: warning.id }} onSaved={saveOrder} onCreateConflict={reload} />}
          </>
        )
      ) : <p role="status">Loading linked work order...</p>}
    </DetailsDialog>
  );
}
