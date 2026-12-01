import { useEffect, useState } from "react";
import { getMaintenanceHistory, workOrderOutcomes } from "../services/api";
import type { MaintenanceHistoryResponse, SensorMeasurement } from "../services/api";
import { formatDateTime } from "./display";

function CompletionReading({ label, reading }: {
  label: string;
  reading: SensorMeasurement | null;
}) {
  return (
    <div>
      <h5>{label}</h5>
      {reading ? (
        <>
          <time dateTime={reading.measured_at}>{formatDateTime(reading.measured_at)}</time>
          <dl>
            <dt>Temperature</dt>
            <dd>{reading.temperature_c} &deg;C</dd>
            <dt>Vibration</dt>
            <dd>{reading.vibration_mm_s} mm/s</dd>
            <dt>Power</dt>
            <dd>{reading.power_kw} kW</dd>
          </dl>
        </>
      ) : <p>No reading within this window.</p>}
    </div>
  );
}

type HistoryResult = {
  request: string;
  data?: MaintenanceHistoryResponse;
};

export function MaintenanceHistory({ assetId, revision }: { assetId: number; revision: number }) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<HistoryResult>();
  const request = `${assetId}:${page}:${revision}:${attempt}`;
  const current = result?.request === request ? result : undefined;
  const data = current?.data;
  const totalPages = result?.data?.total_pages ?? 0;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadHistory() {
      try {
        const response = await getMaintenanceHistory(assetId, page, signal);
        if (signal.aborted) {
          return;
        }

        const lastPage = Math.max(response.total_pages, 1);
        if (page > lastPage) {
          setPage(lastPage);
        } else {
          setResult({ request, data: response });
        }
      } catch {
        if (!signal.aborted) {
          setResult({ request });
        }
      }
    }

    void loadHistory();
    return () => controller.abort();
  }, [assetId, page, request]);

  return (
    <section className="maintenance-history" aria-labelledby="maintenance-history-title">
      <h4 id="maintenance-history-title">Maintenance history</h4>
      {!current && <p role="status">Loading maintenance history...</p>}
      {current && !data && (
        <>
          <p role="alert">Could not load maintenance history.</p>
          <button type="button" className="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </>
      )}
      {data && data.total === 0 && <p>No completed work orders.</p>}
      {data && data.items.length > 0 && (
        <>
          <p>Closest readings within {data.measurement_window_hours} hours on each side of completion.</p>
          <ul className="maintenance-entries">
            {data.items.map(({ work_order: order, measurement_before, measurement_after }) => (
              <li key={order.id}>
                <details className="linked-work-order">
                  <summary>
                    <strong>WO-{order.id} {order.title}</strong>
                    <span>Completed <time dateTime={order.completed_at}>{formatDateTime(order.completed_at)}</time></span>
                  </summary>
                  <dl className="maintenance-notes">
                    <dt>Outcome</dt>
                    <dd>{order.outcome ? workOrderOutcomes[order.outcome] : "Not recorded"}</dd>
                    {order.outcome === "confirmed_failure" && (
                      <>
                        <dt>Failure time</dt>
                        <dd>{order.failure_occurred_at ? (
                          <time dateTime={order.failure_occurred_at}>{formatDateTime(order.failure_occurred_at)}</time>
                        ) : "Not recorded"}</dd>
                      </>
                    )}
                    <dt>Diagnosis</dt>
                    <dd>{order.diagnosis ?? "Not recorded"}</dd>
                    <dt>Intervention</dt>
                    <dd>{order.intervention ?? "Not recorded"}</dd>
                  </dl>
                  <div className="completion-readings">
                    <CompletionReading label="At or before completion" reading={measurement_before} />
                    <CompletionReading label="After completion" reading={measurement_after} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
      {totalPages > 1 && (
        <nav className="pagination" aria-label="Maintenance history pages">
          <button type="button" className="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" className="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}
