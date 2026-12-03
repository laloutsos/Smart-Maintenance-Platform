import { useEffect, useState } from "react";
import { getFailurePrediction } from "../services/api";
import type { FailurePrediction } from "../services/api";
import { formatDateTime } from "./display";

export const liveRefreshMs = 5_000;

const unavailableMessages = {
  unsupported_asset: "The demo model supports pumps.",
  model_unavailable: "The demo model is currently unavailable.",
  insufficient_history: "Waiting for a full hour of sensor readings.",
  stale: "Waiting for new readings. The latest measurement is stale.",
};

export function FailurePredictionPanel({ assetId, refreshRevision }: { assetId: number; refreshRevision: number }) {
  const [prediction, setPrediction] = useState<FailurePrediction | null>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;

    async function refresh() {
      try {
        const result = await getFailurePrediction(assetId, signal);
        if (!signal.aborted) {
          setPrediction(result);
        }
      } catch {
        if (!signal.aborted) {
          setPrediction(null);
        }
      } finally {
        if (!signal.aborted) {
          timer = window.setTimeout(() => void refresh(), liveRefreshMs);
        }
      }
    }

    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [assetId, refreshRevision]);

  const ready = prediction?.status === "ready" ? prediction : undefined;
  const message = prediction === null ? "Could not load the failure prediction." : "Loading prediction...";
  return (
    <section className="panel prediction-panel" aria-labelledby="failure-prediction-title">
      <div className="panel-header">
        <h3 id="failure-prediction-title">ML Failure Prediction</h3>
        {ready && <span className="status-pill online">Live</span>}
      </div>
      {ready ? (
        <>
          <div className="prediction-result">
            <div>
              <p>Next {ready.horizon_minutes} minutes</p>
              <strong className={`status-pill ${ready.elevated ? "warning" : "online"}`}>
                {ready.elevated ? "Elevated risk" : "Below alert threshold"}
              </strong>
            </div>
            <div>
              <p>Model score</p>
              <strong className="prediction-score">{ready.score.toFixed(3)}</strong>
              <span className="prediction-threshold">Threshold {ready.threshold.toFixed(2)}</span>
            </div>
          </div>
          <div className="prediction-details">
            <span>Latest input <time dateTime={ready.measured_at}>{formatDateTime(ready.measured_at)}</time></span>
            <span>Forecast through <time dateTime={ready.forecast_until}>{formatDateTime(ready.forecast_until)}</time></span>
            <span>{ready.model} &middot; Trained on simulated pump data</span>
          </div>
        </>
      ) : (
        <p role="status">{prediction && prediction.status !== "ready" ? unavailableMessages[prediction.status] : message}</p>
      )}
    </section>
  );
}
