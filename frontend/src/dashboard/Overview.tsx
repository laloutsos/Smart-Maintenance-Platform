import type { ReactNode } from "react";
import { AlertTriangle, Boxes, CheckCircle2, ClipboardList } from "lucide-react";
import type { Alert, Asset, WorkOrder } from "../services/api";
import { isOpen, isOperationalAsset } from "./display";

function StatCard({ label, value, description, color, icon }: {
  label: string;
  value: number;
  description: string;
  color: string;
  icon: ReactNode;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <div className={`stat-icon ${color}`}>{icon}</div>
      </div>
      <strong className="stat-value">{value}</strong>
      <span className="stat-description">{description}</span>
    </div>
  );
}

export function Overview({ assets, assetTotal, alerts, workOrders }: {
  assets: Asset[];
  assetTotal: number;
  alerts: Alert[];
  workOrders: WorkOrder[];
}) {
  const operationalAssets = assets.filter((asset) => isOperationalAsset(asset.status)).length;
  const activeAlerts = alerts.filter((alert) => isOpen(alert.status)).length;
  const openWorkOrders = workOrders.filter((order) => isOpen(order.status)).length;

  return (
    <section aria-labelledby="overview-summary-title">

      <div className="section-heading">

        <div>
          <h3 id="overview-summary-title">Maintenance summary</h3>
          <p>
            Monitor your equipment and maintenance operations.
          </p>
        </div>

        <span className="demo-label">
          API DATA
        </span>

      </div>

      {/* Statistics cards */}
      <div className="stats-grid">
        <StatCard
          label="Total Assets"
          value={assetTotal}
          description="Registered assets"
          color="blue"
          icon={<Boxes size={20} />}
        />

        <StatCard
          label="Operational Assets"
          value={operationalAssets}
          description="Currently operational"
          color="green"
          icon={<CheckCircle2 size={20} />}
        />

        <StatCard
          label="Active Alerts"
          value={activeAlerts}
          description="Require attention"
          color="orange"
          icon={<AlertTriangle size={20} />}
        />

        <StatCard
          label="Open Work Orders"
          value={openWorkOrders}
          description="Pending maintenance"
          color="purple"
          icon={<ClipboardList size={20} />}
        />
      </div>

    </section>
  );
}
