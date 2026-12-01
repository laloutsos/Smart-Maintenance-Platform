import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getRecentMeasurements } from "../services/api";
import type { Asset, SensorMeasurement } from "../services/api";
import { SensorOverview } from "./SensorOverview";
import { TemperatureChart } from "./TemperatureChart";

const readingLimit = 30;

function TelemetryReadings({ assetId, assetsLoading }: { assetId?: number; assetsLoading: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ items: SensorMeasurement[] } | { error: true }>();
  const items = result && "items" in result ? result.items : [];
  const failed = Boolean(result && "error" in result);
  const pending = assetsLoading || (assetId !== undefined && !result);

  useEffect(() => {
    if (assetId === undefined) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function loadReadings(id: number) {
      try {
        const response = await getRecentMeasurements(id, signal, readingLimit);
        if (!signal.aborted) {
          setResult({ items: response.items });
        }
      } catch {
        if (!signal.aborted) {
          setResult({ error: true });
        }
      }
    }

    void loadReadings(assetId);
    return () => controller.abort();
  }, [assetId, attempt]);

  function refresh() {
    setResult(undefined);
    setAttempt((value) => value + 1);
  }

  return (
    <>
      <TemperatureChart
        readings={items}
        refreshAction={assetId === undefined ? undefined : (
          <button type="button" className="button" onClick={refresh} disabled={pending}>
            <RefreshCw size={15} aria-hidden="true" />
            {failed ? "Try again" : "Refresh"}
          </button>
        )}
        placeholder={pending ? (
          <p role="status">Loading readings...</p>
        ) : failed ? (
          <p role="alert">Could not load sensor readings.</p>
        ) : (
          <p>{assetId === undefined ? "No equipment available." : "No readings recorded for this asset."}</p>
        )}
      />
      <SensorOverview measurement={items[0]} />
    </>
  );
}

export function TelemetryPanels({ assets, assetsLoading, selectedAsset, onSelectAsset }: {
  assets: Asset[];
  assetsLoading: boolean;
  selectedAsset?: Asset;
  onSelectAsset: (asset: Asset) => void;
}) {
  const activeAsset = selectedAsset ?? assets[0];
  const options = selectedAsset && !assets.some((asset) => asset.id === selectedAsset.id)
    ? [...assets, selectedAsset]
    : assets;

  return (
    <section className="primary-grid" aria-label="Sensor analytics">
      {options.length > 0 && (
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
      )}
      <TelemetryReadings key={activeAsset?.id} assetId={activeAsset?.id} assetsLoading={assetsLoading} />
    </section>
  );
}
