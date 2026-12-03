import { useCallback, useRef, useState } from "react";
import { getAssetTimeline } from "../services/api";
import type { TimelineEvent } from "../services/api";
import { formatDateTime } from "./display";
import { PaginatedDashboardList } from "./PaginatedDashboardList";
import { PredictionWarningReview } from "./PredictionWarningReview";

const eventLabels: Record<TimelineEvent["event_type"], string> = {
  alert_detected: "Alert detected",
  confirmed_failure: "Confirmed failure",
  maintenance_completed: "Maintenance completed",
  prediction_warning: "ML warning",
};

export function AssetTimeline({ assetId, selectedEventId, onSelectEvent, revision, onOrderSaved }: {
  assetId: number;
  selectedEventId?: string;
  onSelectEvent: (event: TimelineEvent) => void;
  revision: number;
  onOrderSaved: () => void;
}) {
  const [filter, setFilter] = useState<TimelineEvent["event_type"] | "">("");
  const [review, setReview] = useState<TimelineEvent & { prediction_warning: NonNullable<TimelineEvent["prediction_warning"]> }>();
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const loadPage = useCallback(
    (options: Parameters<typeof getAssetTimeline>[1]) => getAssetTimeline(assetId, { ...options, eventType: filter || undefined }),
    [assetId, filter],
  );

  return (
    <div className="asset-timeline" id="analytics-events" tabIndex={-1}>
      <PaginatedDashboardList
        key={filter}
        title="Event Timeline"
        itemLabel="events"
        singularItemLabel="event"
        pageSize={5}
        revision={revision}
        emptyMessage={filter ? "No events match this filter." : "No events recorded for this asset."}
        loadPage={loadPage}
        controls={(
          <label className="timeline-filter">
            Event type
            <select value={filter} onChange={(event) => {
              setFilter(event.currentTarget.value as TimelineEvent["event_type"] | "");
            }}>
              <option value="">All events</option>
              {Object.entries(eventLabels).map(([type, label]) => (
                <option key={type} value={type}>{label}</option>
              ))}
            </select>
          </label>
        )}
        renderItem={(event) => {
          const warning = event.prediction_warning;
          return (
            <div className="timeline-entry">
              <button
                type="button"
                className="timeline-event"
                aria-pressed={event.id === selectedEventId}
                onClick={() => onSelectEvent(event)}
              >
                <strong>{eventLabels[event.event_type]}</strong>
                <span>{warning ? `Score ${warning.score.toFixed(3)}` : event.title}</span>
                <time dateTime={event.occurred_at}>{formatDateTime(event.occurred_at)}</time>
              </button>
              {warning && (
                <div className="timeline-warning-actions">
                  <button type="button" className="button" onClick={(click) => {
                    reviewTrigger.current = click.currentTarget;
                    setReview({ ...event, prediction_warning: warning });
                  }}>
                    {event.work_order_id ? `Review WO-${event.work_order_id}` : "Review warning"}
                  </button>
                  {warning.warning_lead_minutes !== null && <span>{warning.warning_lead_minutes} min warning</span>}
                </div>
              )}
            </div>
          );
        }}
      />
      {review && (
        <PredictionWarningReview
          assetId={assetId}
          occurredAt={review.occurred_at}
          warning={review.prediction_warning}
          onOrderSaved={onOrderSaved}
          onDismiss={() => {
            setReview(undefined);
            reviewTrigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}
