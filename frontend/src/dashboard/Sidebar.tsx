import { Activity, AlertTriangle, Boxes, ChartColumn, ClipboardList, Gauge, LayoutDashboard } from "lucide-react";

import { dashboardSections } from "./navigation";
import type { DashboardSection } from "./navigation";

const sectionIcons = {
  overview: LayoutDashboard,
  assets: Boxes,
  alerts: AlertTriangle,
  "work-orders": ClipboardList,
  analytics: Gauge,
  "ml-report": ChartColumn,
};

export function Sidebar({ activeSection }: { activeSection: DashboardSection }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">
          <Activity size={23} aria-hidden="true" />
        </div>
        <div>
          <h1>SmartMaintain</h1>
          <span>Maintenance Platform</span>
        </div>
      </div>

      <div className="nav-label">WORKSPACE</div>
      <nav className="navigation" aria-label="Dashboard sections">
        {(Object.keys(dashboardSections) as DashboardSection[]).map((id) => {
          const Icon = sectionIcons[id];
          const label = dashboardSections[id];
          return (
            <a
              key={id}
              className={id === activeSection ? "nav-item active" : "nav-item"}
              href={`#${id}`}
              aria-label={label}
              aria-current={id === activeSection ? "page" : undefined}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </a>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="system-indicator">
          <span className="online-dot" />
          <div>
            <strong>SmartMaintain API</strong>
            <small>Monitoring workspace</small>
          </div>
        </div>
        <p>SmartMaintain v1.0.0</p>
      </div>
    </aside>
  );
}
