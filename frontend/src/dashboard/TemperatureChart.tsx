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
import type { SensorMeasurement, TimelineEvent } from "../services/api";
import { formatDateTime } from "./display";

const warningThreshold = 80;
const eventMarkerColor = "#6044bc";
const axisTime = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});

export function TemperatureChart({ readings, actions, eventWindow, eventReadingLimit, placeholder }: {
  readings: SensorMeasurement[];
  actions?: ReactNode;
  eventWindow?: { event: TimelineEvent; timeRange: [number, number] };
  eventReadingLimit?: number;
  placeholder: ReactNode;
}) {
  const points = readings.map((reading) => ({
    time: new Date(reading.measured_at).getTime(),
    temperature: reading.temperature_c,
  })).reverse();
  const firstTime = points[0]?.time ?? 0;
  const lastTime = points.at(-1)?.time ?? 0;
  const timeRange: [number, number] = eventWindow?.timeRange ?? (firstTime === lastTime
    ? [firstTime - 60_000, lastTime + 60_000]
    : [firstTime, lastTime]);

  return (
    <section className="panel chart-panel" aria-labelledby="temperature-monitoring-title">
      <div className="panel-header telemetry-readings-heading">
        <h3 id="temperature-monitoring-title">Temperature Monitoring</h3>
        {actions}
      </div>
      {eventWindow && (
        <div className="chart-event-summary">
          <strong>{eventWindow.event.title}</strong>
          <time dateTime={eventWindow.event.occurred_at}>{formatDateTime(eventWindow.event.occurred_at)}</time>
          <span>One hour before to one hour after the event</span>
        </div>
      )}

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
                {eventWindow && (
                  <ReferenceLine
                    x={Date.parse(eventWindow.event.occurred_at)}
                    className="chart-event-marker"
                    stroke={eventMarkerColor}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                  />
                )}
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
            {eventWindow ? (
              <>
                <span><span className="event-line" />Selected event</span>
                <span>
                  {points.length} {points.length === 1 ? "reading" : "readings"}
                  {eventReadingLimit && ` (up to ${eventReadingLimit} per side)`}
                </span>
              </>
            ) : (
              <span>Most recent {points.length === 1 ? "reading" : `${points.length} readings`}</span>
            )}
          </div>
        </>
      ) : <div className="chart-container chart-placeholder">{placeholder}</div>}
    </section>
  );
}
