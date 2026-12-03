import { useEffect, useState } from "react";
import { getAssets } from "../services/api";
import type { AssetWithTelemetry, PaginatedResponse } from "../services/api";

type SearchResponse = {
  query: string;
  page: number;
} & (
  | { data: PaginatedResponse<AssetWithTelemetry>; error?: never }
  | { data?: never; error: string }
);

export function useAssetSearch(revision: number, operationalOnly: boolean) {
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<SearchResponse>();
  const query = text.trim();
  const current = response?.query === query && response.page === page ? response : undefined;
  const totalPages = response?.query === query ? response.data?.total_pages ?? 0 : 0;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await getAssets({ search: query, operationalOnly, page, pageSize: 20, signal: controller.signal });
        if (!controller.signal.aborted) {
          const lastPage = Math.max(1, data.total_pages);
          if (page > lastPage) {
            setPage(lastPage);
          } else {
            setResponse({ query, page, data });
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setResponse({ query, page, error: "Could not search assets. Please try again." });
        }
      }
    }, query ? 300 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, operationalOnly, page, attempt, revision]);

  function changeText(value: string) {
    setText(value);
    if (value.trim() !== query) {
      setPage(1);
      setResponse(undefined);
    }
  }

  function retry() {
    setResponse(undefined);
    setAttempt((value) => value + 1);
  }

  return { text, changeText, query, page, setPage, current, totalPages, retry };
}
