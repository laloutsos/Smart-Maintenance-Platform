import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getAsset, getAssetTimeline, getMeasurements, getRecentMeasurements } from "../services/api";
import type { Asset, SensorMeasurement, TelemetryStatus, TimelineEvent } from "../services/api";
import { AssetTimeline } from "./AssetTimeline";
import { FailurePredictionPanel, liveRefreshMs } from "./FailurePredictionPanel";
import { dashboardHref } from "./navigation";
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
type LinkedReadings = { asset: Asset; event?: TimelineEvent };

function getEventWindow(event: TimelineEvent): EventWindow {
  const time = Date.parse(event.occurred_at);
  return { event, timeRange: [time - eventWindowMs, time + eventWindowMs] };
}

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

function TelemetryReadings({ assetId, assetsLoading, initialEvent, telemetryRevision, workOrdersRevision, onOrderSaved }: {
  assetId?: number;
  initialEvent?: TimelineEvent;
  assetsLoading: boolean;
  telemetryRevision: number;
  workOrdersRevision: number;
  onOrderSaved: () => void;
}) {
  const [telemetry, setTelemetry] = useState<TelemetryStatus | null>();
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [request, setRequest] = useState<ReadingRequest>(() => (
    initialEvent ? { eventWindow: getEventWindow(initialEvent) } : {}
  ));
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

  useEffect(() => {
    if (initialEvent) {
      jumpToAnalytics("analytics-readings");
    }
  }, [initialEvent]);

  function refresh() {
    setRequest((current) => ({ ...current }));
    setStatusAttempt((attempt) => attempt + 1);
  }

  function showEvent(event: TimelineEvent) {
    if (eventWindow?.event.id === event.id) {
      return;
    }

    setRequest({ eventWindow: getEventWindow(event) });
  }

  function showLatest() {
    setRequest({});
    if (initialEvent && assetId !== undefined) {
      window.location.hash = dashboardHref("analytics", { asset: assetId });
    }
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

export function TelemetryPanels({
  assets, assetsLoading, selectedAsset, linkedAssetId, linkedWarningId,
  onSelectAsset, telemetryRevision, workOrdersRevision, onOrderSaved,
}: {
  assets: Asset[];
  assetsLoading: boolean;
  selectedAsset?: Asset;
  linkedAssetId?: number;
  linkedWarningId?: number;
  onSelectAsset: (asset: Asset) => void;
  telemetryRevision: number;
  workOrdersRevision: number;
  onOrderSaved: () => void;
}) {
  const linkKey = `${linkedAssetId}:${linkedWarningId}`;
  const [linkResponse, setLinkResponse] = useState<{ key: string; readings: LinkedReadings | null }>();
  const link = linkResponse?.key === linkKey ? linkResponse.readings : undefined;

  useEffect(() => {
    if (linkedAssetId === undefined) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function loadLink(id: number) {
      try {
        const [asset, timeline] = await Promise.all([
          getAsset(id, signal),
          linkedWarningId === undefined ? undefined : getAssetTimeline(id, {
            page: 1, pageSize: 1, warningId: linkedWarningId, eventType: "prediction_warning", signal,
          }),
        ]);

        if (!signal.aborted) {
          setLinkResponse({ key: linkKey, readings: { asset, event: timeline?.items[0] } });
        }
      } catch {
        if (!signal.aborted) {
          setLinkResponse({ key: linkKey, readings: null });
        }
      }
    }

    void loadLink(linkedAssetId);
    return () => controller.abort();
  }, [linkedAssetId, linkedWarningId, linkKey]);

  if (linkedAssetId !== undefined && link === undefined) {
    return <p className="api-message" role="status">Loading linked readings...</p>;
  }
  if (link === null) {
    return (
      <div className="api-error">
        <p role="alert">Could not open the linked readings.</p>
        <a href={dashboardHref("analytics")}>Open Analytics</a>
      </div>
    );
  }

  const activeAsset = link?.asset ?? selectedAsset ?? assets[0];
  const options = activeAsset && !assets.some((asset) => asset.id === activeAsset.id)
    ? [...assets, activeAsset]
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
                if (linkedAssetId !== undefined) {
                  window.location.hash = dashboardHref("analytics", { asset: asset.id });
                }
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
      {link && linkedWarningId !== undefined && !link.event && (
        <p className="api-message linked-warning-message" role="status">This warning is unavailable for the selected equipment.</p>
      )}
      <TelemetryReadings
        key={`${activeAsset?.id}:${linkedWarningId}`}
        assetId={activeAsset?.id}
        assetsLoading={!link && assetsLoading}
        initialEvent={link?.event}
        telemetryRevision={telemetryRevision}
        workOrdersRevision={workOrdersRevision}
        onOrderSaved={onOrderSaved}
      />
    </section>
  );
}
