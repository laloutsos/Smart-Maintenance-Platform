import { useRef, useState } from "react";
import { ChevronRight, Plus, Search, X } from "lucide-react";
import type { Asset, WorkOrder } from "../services/api";
import { AssetDetails } from "./AssetDetails";
import { AssetForm } from "./AssetForm";
import { DetailsDialog } from "./DetailsDialog";
import { TelemetryStatusDisplay } from "./TelemetryStatusDisplay";
import { formatStatus, getAssetStatusClass } from "./display";
import { dashboardHref } from "./navigation";
import { useAssetSearch } from "./useAssetSearch";

export function AssetMonitoring({ operationalOnly, revision, onOrderSaved, onViewTelemetry, onAssetSaved, onAssetDeleted }: {
  operationalOnly: boolean;
  revision: number;
  onAssetSaved: (asset: Asset) => void;
  onAssetDeleted: (id: number) => void;
  onOrderSaved: (order: WorkOrder, created: boolean) => void;
  onViewTelemetry: (asset: Asset) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [deletedName, setDeletedName] = useState("");
  const [addedAsset, setAddedAsset] = useState<Asset>();
  const addButton = useRef<HTMLButtonElement>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const assetTrigger = useRef<HTMLButtonElement>(null);
  const { text, changeText, query, page, setPage, current, totalPages, retry } = useAssetSearch(revision, operationalOnly);
  const rows = current?.data?.items ?? [];
  const searching = Boolean(query && !current);
  const matchingCount = current?.data?.total;

  function clearSearch() {
    searchInput.current?.focus();
    changeText("");
  }

  function onCreated(asset: Asset) {
    setDeletedName("");
    setAddedAsset(asset);
    setAdding(false);
    onAssetSaved(asset);
  }

  function onEdited(asset: Asset) {
    setSelectedAsset((current) => current?.id === asset.id ? asset : current);
    setAddedAsset((current) => current?.id === asset.id ? asset : current);
    onAssetSaved(asset);
  }

  function onDeleted(asset: Asset) {
    setSelectedAsset((current) => current?.id === asset.id ? null : current);
    setAddedAsset((current) => current?.id === asset.id ? undefined : current);
    setDeletedName(asset.name);
    onAssetDeleted(asset.id);
    searchInput.current?.focus();
  }

  return (
    <section className="panel table-panel" aria-labelledby="assets-title">
      <div className="panel-header">
        <div>
          <h3 id="assets-title">Asset Monitoring</h3>
          <p>Choose a machine to see its readings and maintenance history.</p>
        </div>
        <div className="asset-list-actions">
          {matchingCount !== undefined && !query && (
            <span className="view-all">{matchingCount} {operationalOnly ? "operational" : "registered"}</span>
          )}
          <button
            ref={addButton}
            type="button"
            className="button button-primary"
            aria-haspopup="dialog"
            onClick={() => setAdding(true)}
          >
            <Plus size={16} aria-hidden="true" />
            Add asset
          </button>
        </div>
      </div>

      {deletedName && <p className="asset-save-status" role="status">{deletedName} deleted.</p>}
      {addedAsset && (
        <div className="asset-created">
          <p role="status">{addedAsset.name} added.</p>
          <button
            type="button"
            className="button"
            aria-haspopup="dialog"
            onClick={(event) => {
              assetTrigger.current = event.currentTarget;
              setSelectedAsset(addedAsset);
            }}
          >
            View asset
          </button>
        </div>
      )}

      <div className="asset-search">
        <label className="alert-status-field">
          Filter by asset status
          <select
            value={operationalOnly ? "operational" : ""}
            onChange={(event) => {
              window.location.hash = dashboardHref("assets", { status: event.currentTarget.value });
            }}
          >
            <option value="">All statuses</option>
            <option value="operational">Operational</option>
          </select>
        </label>
        <div className="search-box">
          <Search size={17} aria-hidden="true" />
          <input
            ref={searchInput}
            type="search"
            aria-label="Search assets by name or location"
            placeholder="Search name or location"
            value={text}
            onChange={(event) => changeText(event.target.value)}
          />
          {text && (
            <button type="button" className="clear-search" onClick={clearSearch} aria-label="Clear search">
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>
        {query && (
          <span className="search-count" role="status">
            {searching && "Searching..."}
            {matchingCount !== undefined && `${matchingCount} result${matchingCount === 1 ? "" : "s"}`}
          </span>
        )}
      </div>

      {!query && !current && <p className="table-state" role="status">Loading assets...</p>}
      {current?.error && (
        <div className="table-state">
          <p role="alert">Could not load assets.</p>
          <button type="button" className="button" onClick={retry}>Try again</button>
        </div>
      )}
      {query && matchingCount === 0 && (
        <div className="table-state">
          <p>No assets match your search.</p>
          <button type="button" className="button" onClick={clearSearch}>Clear search</button>
        </div>
      )}
      {!query && matchingCount === 0 && (
        <p className="table-state">{operationalOnly ? "No operational assets found." : "No assets found."}</p>
      )}

      {rows.length > 0 && (
        <div className="table-wrapper">
          <table className="assets-table">
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col" className="asset-extra">Type</th>
                <th scope="col" className="asset-extra">Location</th>
                <th scope="col" className="asset-extra">Asset ID</th>
                <th scope="col">Status</th>
                <th scope="col">Telemetry</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((asset) => (
                <tr key={asset.id}>
                  <th scope="row" className="asset-name">
                    <button
                      className="asset-details-trigger"
                      type="button"
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        assetTrigger.current = event.currentTarget;
                        setSelectedAsset(asset);
                      }}
                    >
                      {asset.name}
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                    <span className="asset-mobile-meta">
                      {asset.asset_type} &middot; {asset.location} &middot; #{asset.id}
                    </span>
                  </th>
                  <td className="asset-extra">{asset.asset_type}</td>
                  <td className="asset-extra">{asset.location}</td>
                  <td className="asset-extra">#{asset.id}</td>
                  <td>
                    <span className={`status-pill ${getAssetStatusClass(asset.status)}`}>
                      {formatStatus(asset.status)}
                    </span>
                  </td>
                  <td><TelemetryStatusDisplay telemetry={asset.telemetry} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="pagination" aria-label="Asset pages">
          <button type="button" className="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" className="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </nav>
      )}
      {adding && (
        <DetailsDialog title="Add asset" onDismiss={() => {
          setAdding(false);
          addButton.current?.focus();
        }}>
          <AssetForm onSaved={onCreated} />
        </DetailsDialog>
      )}
      {selectedAsset && (
        <AssetDetails
          key={selectedAsset.id}
          asset={selectedAsset}
          onOrderSaved={onOrderSaved}
          onAssetSaved={onEdited}
          onAssetDeleted={onDeleted}
          onViewTelemetry={onViewTelemetry}
          onDismiss={() => {
            setSelectedAsset(null);
            if (assetTrigger.current?.isConnected) {
              assetTrigger.current.focus();
            } else {
              searchInput.current?.focus();
            }
          }}
        />
      )}
    </section>
  );
}
