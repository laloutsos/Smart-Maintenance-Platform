import { Activity, Thermometer, Zap } from "lucide-react";
import type { SensorMeasurement } from "../services/api";
import { formatDateTime } from "./display";

const sensors = [
  { key: "temperature_c", label: "Temperature", unit: "°C", color: "orange", Icon: Thermometer },
  { key: "vibration_mm_s", label: "Vibration", unit: "mm/s", color: "blue", Icon: Activity },
  { key: "power_kw", label: "Power consumption", unit: "kW", color: "purple", Icon: Zap },
] as const;
const formatValue = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export function SensorOverview({ measurement, eventWindow = false }: {
  measurement?: SensorMeasurement;
  eventWindow?: boolean;
}) {
  return (
    <div className="panel sensor-panel">
      <div className="panel-header">
        <h3>{eventWindow ? "Last Reading in Window" : "Sensor Overview"}</h3>
      </div>

      <div className="sensor-list">
        {sensors.map(({ key, label, unit, color, Icon }) => (
          <div className="sensor-item" key={key}>
            <div className={`sensor-icon ${color}`}>
              <Icon size={19} aria-hidden="true" />
            </div>
            <div className="sensor-info">
              <span>{label}</span>
              <strong>{measurement ? `${formatValue.format(measurement[key])} ${unit}` : <span aria-label="Unavailable">&mdash;</span>}</strong>
            </div>
          </div>
        ))}
      </div>

      {measurement && (
        <div className="sensor-note">
          <Activity size={16} aria-hidden="true" />
          <span>Recorded <time dateTime={measurement.measured_at}>{formatDateTime(measurement.measured_at)}</time></span>
        </div>
      )}
    </div>
  );
}
