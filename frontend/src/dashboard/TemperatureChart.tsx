import type { ReactNode } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SensorMeasurement } from "../services/api";
import { formatDateTime } from "./display";

const warningThreshold = 80;
const axisTime = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});

export function TemperatureChart({ readings, refreshAction, placeholder }: {
  readings: SensorMeasurement[];
  refreshAction?: ReactNode;
  placeholder: ReactNode;
}) {
  const points = readings.map((reading) => ({
    time: new Date(reading.measured_at).getTime(),
    temperature: reading.temperature_c,
  })).reverse();
  const firstTime = points[0]?.time ?? 0;
  const lastTime = points.at(-1)?.time ?? 0;
  const timeRange: [number, number] = firstTime === lastTime
    ? [firstTime - 60_000, lastTime + 60_000]
    : [firstTime, lastTime];

  return (
    <div className="panel chart-panel">
      <div className="panel-header telemetry-readings-heading">
        <h3>Temperature Monitoring</h3>
        {refreshAction}
      </div>

      {points.length > 0 ? (
        <>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 10, right: 12, left: -12, bottom: 8 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} strokeDasharray="4 4" />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={timeRange}
                  tickFormatter={(value: number) => axisTime.format(value)}
                  tick={{ fill: "#526174", fontSize: 11 }}
                  tickMargin={8}
                  minTickGap={22}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  unit="&deg;C"
                  domain={["auto", "auto"]}
                  tick={{ fill: "#526174", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  labelFormatter={(value) => formatDateTime(new Date(Number(value)).toISOString())}
                  formatter={(value) => [`${value} °C`, "Temperature"]}
                />
                <ReferenceLine y={warningThreshold} ifOverflow="extendDomain" stroke="#ef8354" strokeDasharray="5 5" />
                <Line
                  type="linear"
                  dataKey="temperature"
                  stroke="#4776e6"
                  strokeWidth={2.5}
                  dot={firstTime === lastTime}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-footer">
            <span><span className="threshold-line" />Warning threshold {warningThreshold} &deg;C</span>
            <span>Most recent {points.length === 1 ? "reading" : `${points.length} readings`}</span>
          </div>
        </>
      ) : <div className="chart-container chart-placeholder">{placeholder}</div>}
    </div>
  );
}
