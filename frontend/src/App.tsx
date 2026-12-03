import { useEffect, useState } from "react";
import type { Asset } from "./services/api";
import { Alerts } from "./dashboard/Alerts";
import { AssetMonitoring } from "./dashboard/AssetMonitoring";
import { MlReport } from "./dashboard/MlReport";
import { Overview } from "./dashboard/Overview";
import { Sidebar } from "./dashboard/Sidebar";
import { TelemetryPanels } from "./dashboard/TelemetryPanels";
import { Topbar } from "./dashboard/Topbar";
import { WorkOrders } from "./dashboard/WorkOrders";
import { dashboardSections, useDashboardRoute } from "./dashboard/navigation";
import { useDashboardData } from "./dashboard/useDashboardData";
import "./App.css";

const telemetryRefreshMs = 30_000;

export default function App() {
  const { section, status, outcome, assetId, warningId } = useDashboardRoute();
  const [telemetryAsset, setTelemetryAsset] = useState<Asset>();
  const [workOrdersRevision, setWorkOrdersRevision] = useState(0);
  const [alertsRevision, setAlertsRevision] = useState(0);
  const [assetsRevision, setAssetsRevision] = useState(0);
  const [telemetryRevision, setTelemetryRevision] = useState(0);
  const refreshLivePage = section === "assets" || section === "analytics" || section === "ml-report";

  useEffect(() => {
    if (!refreshLivePage) {
      return;
    }
    const timer = window.setInterval(() => setTelemetryRevision((revision) => revision + 1), telemetryRefreshMs);
    return () => window.clearInterval(timer);
  }, [refreshLivePage]);

  const { assets, summary, loading, error, removeAsset } = useDashboardData(
    section,
    workOrdersRevision,
    alertsRevision,
    assetsRevision,
  );
  const hasOwnData = section !== "overview" && section !== "analytics";

  function onOrderSaved() {
    setWorkOrdersRevision((value) => value + 1);
  }

  function onAssetSaved(asset: Asset) {
    setTelemetryAsset((selected) => selected?.id === asset.id ? asset : selected);
    setAssetsRevision((value) => value + 1);
  }

  function onAssetDeleted(id: number) {
    removeAsset(id);
    setTelemetryAsset((selected) => selected?.id === id ? undefined : selected);
    setAssetsRevision((value) => value + 1);
  }

  const pages = {
    overview: <Overview summary={summary} />,
    assets: (
      <AssetMonitoring
        key={status === "operational" ? "operational" : "all"}
        operationalOnly={status === "operational"}
        onOrderSaved={onOrderSaved}
        onViewTelemetry={setTelemetryAsset}
        revision={assetsRevision + telemetryRevision}
        onAssetSaved={onAssetSaved}
        onAssetDeleted={onAssetDeleted}
      />
    ),
    alerts: (
      <Alerts
        assets={assets}
        status={status}
        revision={alertsRevision}
        onOrderSaved={onOrderSaved}
        onAlertSaved={() => setAlertsRevision((value) => value + 1)}
      />
    ),
    "work-orders": <WorkOrders assets={assets} status={status} revision={workOrdersRevision} onOrderSaved={onOrderSaved} />,
    "ml-report": (
      <MlReport outcome={outcome} revision={telemetryRevision + workOrdersRevision} onOrderSaved={onOrderSaved} />
    ),
    analytics: (
      <TelemetryPanels
        assets={assets}
        assetsLoading={loading}
        selectedAsset={telemetryAsset}
        linkedAssetId={assetId}
        linkedWarningId={warningId}
        onSelectAsset={setTelemetryAsset}
        telemetryRevision={telemetryRevision}
        workOrdersRevision={workOrdersRevision}
        onOrderSaved={onOrderSaved}
      />
    ),
  };

  return (
    <div className="app-shell">
      <Sidebar activeSection={section} />
      <main
        className={section === "overview" ? "main-content overview-page" : "main-content"}
        aria-labelledby="dashboard-page-title"
      >
        <Topbar title={dashboardSections[section]} />
        <div className="dashboard-content">
          {!hasOwnData && loading && <div className="api-message" role="status">Loading dashboard data...</div>}
          {!hasOwnData && error && (
            <div className="api-error" role="alert">Unable to connect to SmartMaintain API: {error}</div>
          )}
          {pages[section]}
          <footer className="page-footer">
            SmartMaintain &middot; IoT Predictive Maintenance Platform
          </footer>
        </div>
      </main>
    </div>
  );
}
