import { useEffect, useState } from "react";
import type { Asset } from "./services/api";
import { Alerts } from "./dashboard/Alerts";
import { AssetMonitoring } from "./dashboard/AssetMonitoring";
import { Overview } from "./dashboard/Overview";
import { Sidebar } from "./dashboard/Sidebar";
import { TelemetryPanels } from "./dashboard/TelemetryPanels";
import { Topbar } from "./dashboard/Topbar";
import { WorkOrders } from "./dashboard/WorkOrders";
import { dashboardSections, useDashboardSection } from "./dashboard/navigation";
import { useDashboardData } from "./dashboard/useDashboardData";
import "./App.css";

const telemetryRefreshMs = 30_000;

export default function App() {
  const section = useDashboardSection();
  const [telemetryAsset, setTelemetryAsset] = useState<Asset>();
  const [workOrdersRevision, setWorkOrdersRevision] = useState(0);
  const [alertsRevision, setAlertsRevision] = useState(0);
  const [assetsRevision, setAssetsRevision] = useState(0);
  const [telemetryRevision, setTelemetryRevision] = useState(0);
  const showingTelemetry = section === "assets" || section === "analytics";
  const assetListRefresh = section === "assets" ? telemetryRevision : undefined;

  useEffect(() => {
    if (!showingTelemetry) {
      return;
    }
    const timer = window.setInterval(() => setTelemetryRevision((revision) => revision + 1), telemetryRefreshMs);
    return () => window.clearInterval(timer);
  }, [showingTelemetry]);

  const { assets, summary, assetTotal, loading, error, removeAsset } = useDashboardData(
    section === "overview",
    workOrdersRevision,
    alertsRevision,
    assetsRevision,
    assetListRefresh,
  );
  const hasOwnData = section === "alerts" || section === "work-orders";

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
        assets={assets}
        assetTotal={assetTotal}
        loading={loading}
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
        revision={alertsRevision}
        onOrderSaved={onOrderSaved}
        onAlertSaved={() => setAlertsRevision((value) => value + 1)}
      />
    ),
    "work-orders": <WorkOrders assets={assets} revision={workOrdersRevision} onOrderSaved={onOrderSaved} />,
    analytics: (
      <TelemetryPanels
        assets={assets}
        assetsLoading={loading}
        selectedAsset={telemetryAsset}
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
      <main className="main-content" aria-labelledby="dashboard-page-title">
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
