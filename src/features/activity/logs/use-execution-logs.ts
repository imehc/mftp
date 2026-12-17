import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type {
  AppError,
  DiagnosticOperation,
  LogReadProgress,
} from "~/bindings";
import { toIpcError } from "~/lib/errors";
import { createSubscription } from "~/lib/event-subscription";
import { ACTIVITY_PANEL } from "~/lib/events";

import { clearLogQueries, logPageQuery, refreshLogQueries } from "./queries";

export const LOG_FALLBACK_MS = 5000;

/** 根运行期只装一次事件桥接；活动与历史消费者读取同一摘要查询。 */
export function useExecutionLogs() {
  const client = useQueryClient();
  const [readProgress, setReadProgress] = useState<LogReadProgress | null>(
    null,
  );
  const query = useQuery(logPageQuery(setReadProgress));
  const [failure, setFailure] = useState<AppError | null>(null);
  const operations =
    query.data?.entries
      .map((entry) => entry.operation)
      .filter((entry): entry is DiagnosticOperation => entry !== null) ?? [];
  const hasRunning = operations.some((item) => item.status === "running");
  const shouldPoll = useEffectEvent(
    () =>
      hasRunning ||
      (typeof window !== "undefined" &&
        window.location.pathname.replace(/\/+$/, "") === "/activity"),
  );
  const scheduleRef = useRef<() => void>(() => {});

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      clearTimeout(timer);
      if (closed || document.hidden || !shouldPoll()) return;
      timer = setTimeout(() => {
        if (closed) return;
        if (document.hidden || !shouldPoll()) return;
        void refreshLogQueries(client);
        schedule();
      }, LOG_FALLBACK_MS);
    };

    scheduleRef.current = schedule;

    const onVisibilityChange = () => {
      if (closed) return;
      if (document.hidden) {
        clearTimeout(timer);
        return;
      }
      if (shouldPoll()) {
        void refreshLogQueries(client);
        schedule();
      }
    };

    const subscription = createSubscription(
      () =>
        listen(ACTIVITY_PANEL, () => {
          if (closed) return;
          void refreshLogQueries(client);
          schedule();
        }),
      { onError: (cause) => setFailure(toIpcError(cause).payload) },
    );
    document.addEventListener("visibilitychange", onVisibilityChange);
    schedule();
    return () => {
      closed = true;
      clearTimeout(timer);
      scheduleRef.current = () => {};
      document.removeEventListener("visibilitychange", onVisibilityChange);
      subscription.dispose();
    };
  }, [client]);

  useEffect(() => {
    if (hasRunning) scheduleRef.current();
  }, [hasRunning]);
  return {
    operations,
    discarded: query.data?.health.discarded ?? 0,
    error: failure ?? query.error?.payload ?? query.data?.health.error ?? null,
    loading: query.isLoading,
    readProgress: query.isFetching ? readProgress : null,
    refresh: () => {
      setFailure(null);
      void refreshLogQueries(client);
      scheduleRef.current();
    },
    clear: () => {
      setReadProgress(null);
      return clearLogQueries(client);
    },
    recordFailure: (cause: unknown) => setFailure(toIpcError(cause).payload),
  };
}

export type ExecutionLogs = ReturnType<typeof useExecutionLogs>;
