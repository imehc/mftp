import { useEffect, useState } from "react";

import type { TranslationHistoryEntry } from "~/bindings";
import { toIpcError } from "~/lib/errors";
import { translationHistory } from "~/lib/ipc";

const PAGE_SIZE = 30;

/** 私人原文与译文仅留在弹窗生命周期内；追加读取失败保留已加载的记录。 */
export function useTranslationHistory(search: string, revision: number) {
  const identity = JSON.stringify([search, revision]);
  const [position, setPosition] = useState({ identity: "", offset: 0 });
  const [retryCount, setRetryCount] = useState(0);
  const offset = position.identity === identity ? position.offset : 0;
  const requestKey = JSON.stringify([identity, offset, retryCount]);
  const [result, setResult] = useState<{
    identity: string;
    requestKey: string;
    rows: TranslationHistoryEntry[] | null;
    hasMore: boolean;
    error: ReturnType<typeof toIpcError> | null;
  } | null>(null);
  const current = result?.identity === identity ? result : null;
  const loading = current?.requestKey !== requestKey;
  const error = loading ? null : current?.error;

  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        void translationHistory(search, offset)
          .then((rows) => {
            if (!active) return;
            setResult((previous) => ({
              identity,
              requestKey,
              rows: [
                ...new Map(
                  [
                    ...(offset > 0 && previous?.identity === identity
                      ? (previous.rows ?? [])
                      : []),
                    ...rows.slice(0, PAGE_SIZE),
                  ].map((row) => [row.id, row]),
                ).values(),
              ],
              hasMore: rows.length > PAGE_SIZE,
              error: null,
            }));
          })
          .catch((failure) => {
            if (!active) return;
            setResult((previous) => ({
              identity,
              requestKey,
              rows: previous?.identity === identity ? previous.rows : null,
              hasMore: previous?.identity === identity && previous.hasMore,
              error: toIpcError(failure),
            }));
          });
      },
      search && offset === 0 ? 150 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [identity, requestKey, search, offset]);

  return {
    rows: current?.rows ?? null,
    hasMore: current?.hasMore ?? false,
    loading,
    error,
    cursor: offset,
    loadMore: () => {
      if (!loading && !error && current?.hasMore)
        setPosition({ identity, offset: offset + PAGE_SIZE });
    },
    retry: () => setRetryCount((value) => value + 1),
  };
}
