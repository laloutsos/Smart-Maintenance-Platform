import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import type { PaginatedResponse } from "../services/api";

type ListResponse<T> = { request: string; page: number; data?: PaginatedResponse<T>; failed?: boolean };

export function PaginatedDashboardList<T extends { id: number | string }>({
  title, itemLabel, singularItemLabel, emptyMessage, loadPage, renderItem, controls, revision = 0, pageSize = 20,
}: {
  title: string;
  itemLabel: string;
  singularItemLabel?: string;
  emptyMessage: string;
  loadPage: (options: { page: number; pageSize: number; signal: AbortSignal }) => Promise<PaginatedResponse<T>>;
  renderItem: (item: T) => ReactNode;
  controls?: ReactNode;
  revision?: number;
  pageSize?: number;
}) {
  const headingId = useId();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<ListResponse<T>>();
  const request = `${page}:${attempt}:${revision}`;
  const current = response?.request === request ? response : undefined;
  const data = response?.page === page ? response.data : undefined;
  const previousPages = response?.data?.total_pages ?? 0;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const data = await loadPage({ page, pageSize, signal });
        if (signal.aborted) {
          return;
        }

        const lastPage = Math.max(1, data.total_pages);
        if (page > lastPage) {
          setPage(lastPage);
        } else {
          setResponse({ request, page, data });
        }
      } catch {
        if (!signal.aborted) {
          setResponse((previous) => ({
            request,
            page,
            data: previous?.page === page ? previous.data : undefined,
            failed: true,
          }));
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [loadPage, page, pageSize, request]);

  return (
    <section className="panel table-panel dashboard-list" aria-labelledby={headingId}>
      <div className="panel-header">
        <h3 id={headingId}>{title}</h3>
        {data && <span className="view-all">{data.total} {data.total === 1 ? singularItemLabel ?? itemLabel : itemLabel}</span>}
      </div>

      {controls}
      {!current && !data && <p className="table-state" role="status">Loading {itemLabel}...</p>}
      {current?.failed && (
        <div className="table-state">
          <p role="alert">Could not load {itemLabel}.</p>
          <button type="button" className="button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
          {page > 1 && previousPages <= 1 && (
            <button type="button" className="button" onClick={() => setPage(page - 1)}>
              Previous page
            </button>
          )}
        </div>
      )}
      {data && (data.items.length > 0 ? (
        <ul className="compact-list">
          {data.items.map((item) => <li className="compact-row" key={item.id}>{renderItem(item)}</li>)}
        </ul>
      ) : <p className="table-state">{emptyMessage}</p>)}
      {previousPages > 1 && (
        <nav className="pagination" aria-label={`${title} pages`}>
          <button type="button" className="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {previousPages}</span>
          <button type="button" className="button" disabled={page >= previousPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}
