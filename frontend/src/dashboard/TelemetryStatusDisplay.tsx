import type { TelemetryStatus } from "../services/api";
import { formatDateTime } from "./display";

const display = {
  recent: { label: "Recent", color: "online" },
  stale: { label: "Stale", color: "warning" },
  no_readings: { label: "No readings", color: "offline" },
};

export function TelemetryStatusDisplay({ telemetry }: { telemetry: TelemetryStatus }) {
  const { label, color } = display[telemetry.status];
  return (
    <div className="telemetry-status">
      <span className={`status-pill ${color}`}>{label}</span>
      {telemetry.last_measured_at && (
        <time dateTime={telemetry.last_measured_at}>{formatDateTime(telemetry.last_measured_at)}</time>
      )}
    </div>
  );
}
