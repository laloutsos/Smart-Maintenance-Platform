import type { ReactNode } from "react";
import { AlertTriangle, Boxes, CheckCircle2, ChevronRight, ClipboardList } from "lucide-react";
import type { DashboardSummary } from "../services/api";
import { dashboardHref } from "./navigation";

function StatCard({ label, value, description, color, icon, href }: {
  label: string;
  value?: number;
  description: string;
  color: string;
  icon: ReactNode;
  href: string;
}) {
  return (
    <a className="stat-card" href={href}>
      <div className="stat-top">
        <span>{label}</span>
        <div className={`stat-icon ${color}`} aria-hidden="true">{icon}</div>
      </div>
      <strong className="stat-value">{value ?? "\u2014"}</strong>
      <span className="stat-description">{description}<ChevronRight size={17} aria-hidden="true" /></span>
    </a>
  );
}

export function Overview({ summary }: { summary?: DashboardSummary }) {
  return (
    <section className="overview-summary" aria-labelledby="overview-summary-title">
      <h3 id="overview-summary-title">Maintenance summary</h3>
      <div className="stats-grid">
        <StatCard
          label="Total Assets"
          href={dashboardHref("assets")}
          value={summary?.total_assets}
          description="Registered assets"
          color="blue"
          icon={<Boxes size={20} />}
        />

        <StatCard
          label="Operational Assets"
          href={dashboardHref("assets", { status: "operational" })}
          value={summary?.operational_assets}
          description="Currently operational"
          color="green"
          icon={<CheckCircle2 size={20} />}
        />

        <StatCard
          label="Active Alerts"
          href={dashboardHref("alerts", { status: "active" })}
          value={summary?.active_alerts}
          description="Require attention"
          color="orange"
          icon={<AlertTriangle size={20} />}
        />

        <StatCard
          label="Open Work Orders"
          href={dashboardHref("work-orders", { status: "active" })}
          value={summary?.open_work_orders}
          description="Pending maintenance"
          color="purple"
          icon={<ClipboardList size={20} />}
        />
      </div>
    </section>
  );
}
