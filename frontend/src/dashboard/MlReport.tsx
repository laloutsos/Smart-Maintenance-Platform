import { useCallback, useRef, useState } from "react";
import { getWarningReport, workOrderOutcomes } from "../services/api";
import type { WarningReport, WarningReportFilter, WarningReportItem } from "../services/api";
import { formatDateTime } from "./display";
import { dashboardHref } from "./navigation";
import { PaginatedDashboardList } from "./PaginatedDashboardList";
import { PredictionWarningReview } from "./PredictionWarningReview";

const outcomeOptions: Record<WarningReportFilter, string> = {
  pending: "Outcome not recorded",
  ...workOrderOutcomes,
};
const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function formatMinutes(minutes: number) {
  return `${numberFormat.format(minutes)} min`;
}

function WarningSummary({ summary }: { summary: WarningReport["summary"] }) {
  return (
    <dl className="warning-report-summary" aria-label="All warnings summary">
      <div><dt>Recorded warnings</dt><dd>{summary.total_warnings}</dd></div>
      <div><dt>Outcomes not recorded</dt><dd>{summary.outcomes_pending}</dd></div>
      <div><dt>Warnings followed by failure in forecast</dt><dd>{summary.failures_in_forecast}</dd></div>
      <div>
        <dt>Median warning time</dt>
        <dd>{summary.median_warning_minutes === null ? "\u2014" : formatMinutes(summary.median_warning_minutes)}</dd>
      </div>
    </dl>
  );
}

function WarningRow({ warning, onReview }: {
  warning: WarningReportItem;
  onReview: (trigger: HTMLButtonElement) => void;
}) {
  let timing: string | undefined;
  if (warning.warning_lead_minutes !== null) {
    timing = `${formatMinutes(warning.warning_lead_minutes)} warning`;
  } else if (warning.outcome === "confirmed_failure") {
    timing = warning.failure_occurred_at ? "Failure outside forecast window" : "Failure time not recorded";
  }

  return (
    <div className="warning-report-row">
      <div className="compact-main">
        <strong>{warning.asset_name}</strong>
        <span>Issued <time dateTime={warning.occurred_at}>{formatDateTime(warning.occurred_at)}</time></span>
        <span>Forecast through <time dateTime={warning.forecast_until}>{formatDateTime(warning.forecast_until)}</time></span>
        <span>Score {warning.score.toFixed(3)} &middot; Model <code>{warning.model_version.slice(0, 12)}</code></span>
      </div>
      <div className="compact-main">
        <span className={`status-pill ${warning.outcome === null || warning.outcome === "confirmed_failure" ? "warning" : "offline"}`}>
          {outcomeOptions[warning.outcome ?? "pending"]}
        </span>
        {timing && <strong>{timing}</strong>}
        {warning.failure_occurred_at && (
          <span>Failure <time dateTime={warning.failure_occurred_at}>{formatDateTime(warning.failure_occurred_at)}</time></span>
        )}
        <div className="warning-report-actions">
          <button type="button" className="button" onClick={(event) => onReview(event.currentTarget)}>
            {warning.work_order_id === null ? "Review warning" : `Review WO-${warning.work_order_id}`}
          </button>
          <a className="button" href={dashboardHref("analytics", { asset: warning.asset_id, warning: warning.id })}>
            View readings
          </a>
        </div>
      </div>
    </div>
  );
}

export function MlReport({ outcome, revision, onOrderSaved }: {
  outcome: string | null;
  revision: number;
  onOrderSaved: () => void;
}) {
  const [review, setReview] = useState<WarningReportItem>();
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const filter = useRef<HTMLSelectElement>(null);
  const selected = (Object.keys(outcomeOptions) as WarningReportFilter[]).find((value) => value === outcome);
  const loadPage = useCallback((options: Parameters<typeof getWarningReport>[0]) => (
    getWarningReport({ ...options, outcome: selected })
  ), [selected]);

  function dismissReview() {
    setReview(undefined);
    if (reviewTrigger.current?.isConnected) {
      reviewTrigger.current.focus();
    } else {
      filter.current?.focus();
    }
  }

  return (
    <>
      <PaginatedDashboardList
        key={selected ?? "all"}
        title="ML warning outcomes"
        itemLabel="warnings"
        singularItemLabel="warning"
        emptyMessage={selected ? "No warnings match this outcome." : "No ML warnings recorded yet."}
        loadPage={loadPage}
        revision={revision}
        renderSummary={({ summary }) => <WarningSummary summary={summary} />}
        controls={(
          <label className="alert-status-field warning-report-filter">
            Filter by outcome
            <select
              ref={filter}
              value={selected ?? ""}
              onChange={(event) => {
                window.location.hash = dashboardHref("ml-report", { outcome: event.currentTarget.value });
              }}
            >
              <option value="">All outcomes</option>
              {Object.entries(outcomeOptions).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        )}
        renderItem={(warning) => (
          <WarningRow warning={warning} onReview={(trigger) => {
            reviewTrigger.current = trigger;
            setReview(warning);
          }} />
        )}
      />
      {review && (
        <PredictionWarningReview
          key={review.id}
          assetId={review.asset_id}
          assetName={review.asset_name}
          occurredAt={review.occurred_at}
          warning={review}
          onOrderSaved={onOrderSaved}
          onDismiss={dismissReview}
        />
      )}
    </>
  );
}
