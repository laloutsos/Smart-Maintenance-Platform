import { useRef, useState } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import type { Asset, WorkOrder } from "../services/api";
import { AssetDetails } from "./AssetDetails";
import { formatStatus, getAssetStatusClass } from "./display";
import { useAssetSearch } from "./useAssetSearch";

export function AssetMonitoring({ assets, assetTotal, loading, onOrderSaved, onViewTelemetry }: {
  assets: Asset[];
  assetTotal: number;
  loading: boolean;
  onOrderSaved: (order: WorkOrder, created: boolean) => void;
  onViewTelemetry: (asset: Asset) => void;
}) {
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const assetTrigger = useRef<HTMLButtonElement>(null);
  const { text, changeText, query, page, setPage, current, totalPages, retry } = useAssetSearch();
  const rows = query ? (current?.data?.items ?? []) : assets;
  const searching = Boolean(query && !current);
  const matchingCount = current?.data?.total;

  function clearSearch() {
    searchInput.current?.focus();
    changeText("");
  }

  return (
    <section className="panel table-panel" aria-labelledby="assets-title">
      <div className="panel-header">
        <div>
          <h3 id="assets-title">Asset Monitoring</h3>
          <p>Choose a machine to see its readings and maintenance history.</p>
        </div>
        <span className="view-all">{assetTotal} registered</span>
      </div>

      <div className="asset-search">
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

      {current?.error && (
        <div className="table-state">
          <p role="alert">Could not search assets.</p>
          <button type="button" className="button" onClick={retry}>Try again</button>
        </div>
      )}
      {matchingCount === 0 && (
        <div className="table-state">
          <p>No assets match your search.</p>
          <button type="button" className="button" onClick={clearSearch}>Clear search</button>
        </div>
      )}
      {!query && !loading && rows.length === 0 && <p className="table-state">No assets found.</p>}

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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {query && totalPages > 1 && (
        <nav className="pagination" aria-label="Asset search pages">
          <button type="button" className="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" className="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </nav>
      )}
      {selectedAsset && (
        <AssetDetails
          key={selectedAsset.id}
          asset={selectedAsset}
          onOrderSaved={onOrderSaved}
          onViewTelemetry={onViewTelemetry}
          onDismiss={() => {
            setSelectedAsset(null);
            assetTrigger.current?.focus();
          }}
        />
      )}
    </section>
  );
}
