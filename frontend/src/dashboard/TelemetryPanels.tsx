import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getAsset, getMeasurements, getRecentMeasurements } from "../services/api";
import type { Asset, SensorMeasurement, TelemetryStatus, TimelineEvent } from "../services/api";
import { AssetTimeline } from "./AssetTimeline";
import { FailurePredictionPanel, liveRefreshMs } from "./FailurePredictionPanel";
import { SensorOverview } from "./SensorOverview";
import { TelemetryStatusDisplay } from "./TelemetryStatusDisplay";
import { TemperatureChart } from "./TemperatureChart";

const readingLimit = 30;
const eventReadingLimit = 100;
const eventWindowMs = 60 * 60 * 1_000;

type EventWindow = {
  event: TimelineEvent;
  timeRange: [number, number];
};

type ReadingResult = { items: SensorMeasurement[]; limited?: boolean } | { error: true };
type ReadingRequest = { eventWindow?: EventWindow };

async function getEventReadings(assetId: number, { event, timeRange }: EventWindow, signal: AbortSignal) {
  const [start, end] = timeRange;
  const [before, after] = await Promise.all([
    getMeasurements(assetId, {
      startAt: new Date(start).toISOString(),
      endAt: event.occurred_at,
      order: "desc",
      pageSize: eventReadingLimit,
      signal,
    }),
    getMeasurements(assetId, {
      startAt: event.occurred_at,
      endAt: new Date(end).toISOString(),
      order: "asc",
      pageSize: eventReadingLimit,
      signal,
    }),
  ]);

  // Both intervals include the event time, so a reading at that instant can appear twice.
  const unique = new Map([...before.items, ...after.items].map((reading) => [reading.id, reading]));
  const items = [...unique.values()].sort((first, second) =>
    Date.parse(second.measured_at) - Date.parse(first.measured_at) || second.id - first.id
  );
  return { items, limited: before.total > before.items.length || after.total > after.items.length };
}

function TelemetryReadings({ assetId, assetsLoading, telemetryRevision, workOrdersRevision, onOrderSaved }: {
  assetId?: number;
  assetsLoading: boolean;
  telemetryRevision: number;
  workOrdersRevision: number;
  onOrderSaved: () => void;
}) {
  const [telemetry, setTelemetry] = useState<TelemetryStatus | null>();
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [request, setRequest] = useState<ReadingRequest>({});
  const [response, setResponse] = useState<{ request: ReadingRequest; result: ReadingResult }>();
  const { eventWindow } = request;
  const result = response?.request === request ? response.result : undefined;
  const items = result && "items" in result ? result.items : [];
  const failed = Boolean(result && "error" in result);
  const pending = assetsLoading || (assetId !== undefined && !result);

  useEffect(() => {
    if (assetId === undefined) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    let timer: number | undefined;

    async function loadReadings(id: number) {
      try {
        const result = request.eventWindow
          ? await getEventReadings(id, request.eventWindow, signal)
          : await getRecentMeasurements(id, signal, readingLimit);
        if (!signal.aborted) {
          setResponse({ request, result });
        }
      } catch {
        if (!signal.aborted) {
          setResponse({ request, result: { error: true } });
        }
      } finally {
        if (!signal.aborted && !request.eventWindow) {
          timer = window.setTimeout(() => void loadReadings(id), liveRefreshMs);
        }
      }
    }

    void loadReadings(assetId);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [assetId, request]);

  useEffect(() => {
    if (assetId === undefined) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function loadStatus(id: number) {
      try {
        const asset = await getAsset(id, signal);
        if (!signal.aborted) {
          setTelemetry(asset.telemetry);
        }
      } catch {
        if (!signal.aborted) {
          setTelemetry(null);
        }
      }
    }

    void loadStatus(assetId);
    return () => controller.abort();
  }, [assetId, telemetryRevision, statusAttempt]);

  function refresh() {
    setRequest((current) => ({ ...current }));
    setStatusAttempt((attempt) => attempt + 1);
  }

  function showEvent(event: TimelineEvent) {
    if (eventWindow?.event.id === event.id) {
      return;
    }

    const time = Date.parse(event.occurred_at);
    setRequest({ eventWindow: { event, timeRange: [time - eventWindowMs, time + eventWindowMs] } });
  }

  function showLatest() {
    setRequest({});
  }

  let message = "No readings recorded for this asset.";
  if (eventWindow) {
    message = "No sensor readings recorded within one hour of this event.";
  } else if (assetId === undefined) {
    message = "No equipment available.";
  }

  return (
    <>
      <div className="telemetry-main">
        {assetId !== undefined && <FailurePredictionPanel assetId={assetId} refreshRevision={statusAttempt} />}
        <div id="analytics-readings" className="analytics-readings" tabIndex={-1}>
          <TemperatureChart
            readings={items}
            eventWindow={eventWindow}
            eventReadingLimit={result && "items" in result && result.limited ? eventReadingLimit : undefined}
            actions={assetId === undefined ? undefined : (
              <div className="telemetry-actions">
                {eventWindow && (
                  <button type="button" className="button" onClick={showLatest}>Latest readings</button>
                )}
                <button type="button" className="button" onClick={refresh} disabled={pending}>
                  <RefreshCw size={15} aria-hidden="true" />
                  {failed ? "Try again" : "Refresh"}
                </button>
              </div>
            )}
            placeholder={pending ? (
              <p role="status">Loading readings...</p>
            ) : failed ? (
              <p role="alert">Could not load sensor readings.</p>
            ) : (
              <p>{message}</p>
            )}
          />
        </div>
        <SensorOverview measurement={items[0]} eventWindow={Boolean(eventWindow)} />
      </div>
      <div className="telemetry-sidebar">
        {assetId !== undefined && (
          <>
            <section className="panel telemetry-status-panel" aria-labelledby="telemetry-status-title">
              <div className="panel-header"><h3 id="telemetry-status-title">Telemetry Status</h3></div>
              <div aria-live="polite">
                {telemetry ? <TelemetryStatusDisplay telemetry={telemetry} /> : (
                  <p>{telemetry === null ? "Could not load telemetry status." : "Loading telemetry status..."}</p>
                )}
              </div>
            </section>
            <AssetTimeline
              assetId={assetId}
              selectedEventId={eventWindow?.event.id}
              onSelectEvent={showEvent}
              revision={telemetryRevision + workOrdersRevision + statusAttempt}
              onOrderSaved={onOrderSaved}
            />
          </>
        )}
      </div>
    </>
  );
}

function jumpToAnalytics(id: string) {
  const panel = document.getElementById(id);
  panel?.focus({ preventScroll: true });
  panel?.scrollIntoView({ block: "start" });
}

export function TelemetryPanels({ assets, assetsLoading, selectedAsset, onSelectAsset, telemetryRevision, workOrdersRevision, onOrderSaved }: {
  assets: Asset[];
  assetsLoading: boolean;
  selectedAsset?: Asset;
  onSelectAsset: (asset: Asset) => void;
  telemetryRevision: number;
  workOrdersRevision: number;
  onOrderSaved: () => void;
}) {
  const activeAsset = selectedAsset ?? assets[0];
  const options = selectedAsset && !assets.some((asset) => asset.id === selectedAsset.id)
    ? [...assets, selectedAsset]
    : assets;

  return (
    <section className="primary-grid" aria-label="Sensor analytics">
      {options.length > 0 && (
        <div className="analytics-toolbar">
          <label className="telemetry-selector">
            Equipment
            <select value={activeAsset?.id} onChange={(event) => {
              const id = Number(event.currentTarget.value);
              const asset = options.find((option) => option.id === id);
              if (asset) {
                onSelectAsset(asset);
              }
            }}>
              {options.map((asset) => (
                <option key={asset.id} value={asset.id}>{asset.name} ({asset.location})</option>
              ))}
            </select>
          </label>
          <div className="analytics-shortcuts" role="group" aria-label="Analytics shortcuts">
            <button type="button" className="button" onClick={() => jumpToAnalytics("analytics-readings")}>Readings</button>
            <button type="button" className="button" onClick={() => jumpToAnalytics("analytics-events")}>Events</button>
          </div>
        </div>
      )}
      <TelemetryReadings
        key={activeAsset?.id}
        assetId={activeAsset?.id}
        assetsLoading={assetsLoading}
        telemetryRevision={telemetryRevision}
        workOrdersRevision={workOrdersRevision}
        onOrderSaved={onOrderSaved}
      />
    </section>
  );
}
