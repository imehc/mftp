import { type QueryClient, queryOptions } from "@tanstack/react-query";

import type { LogPage, LogReadProgress } from "~/bindings";
import { type IpcError, toIpcError } from "~/lib/errors";
import { listenLogReadProgress } from "~/lib/events";
import { diagnosticsClear, logsDetail, logsPage } from "~/lib/ipc";
import { ipcQuery } from "~/lib/query-client";
import { refreshQueries } from "~/lib/query-invalidation";

const LOG_PROGRESS_DELAY_MS = 400;
const LOG_PROGRESS_MERGE_MS = 160;

export const logPageKey = ["logs", "page"] as const;

export const logPageQuery = (
  onProgress?: (progress: LogReadProgress | null) => void,
) =>
  queryOptions<LogPage, IpcError>({
    queryKey: logPageKey,
    queryFn: async ({ signal }) => {
      if (!onProgress) {
        try {
          return await logsPage(undefined, 500);
        } catch (error) {
          throw toIpcError(error);
        }
      }
      const requestId = crypto.randomUUID();
      let active = !signal.aborted;
      let unlisten: (() => void) | null = null;
      let latest: LogReadProgress | null = null;
      let shown = false;
      let showTimer: ReturnType<typeof setTimeout> | null = null;
      let flushTimer: ReturnType<typeof setTimeout> | null = null;

      const clearTimers = () => {
        if (showTimer !== null) {
          clearTimeout(showTimer);
          showTimer = null;
        }
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
      };

      const flush = () => {
        if (!active || !shown || !latest) return;
        onProgress(latest);
      };

      const release = () => {
        active = false;
        clearTimers();
        const dispose = unlisten;
        unlisten = null;
        dispose?.();
        onProgress(null);
      };

      const onAbort = () => release();
      signal.addEventListener("abort", onAbort, { once: true });
      // 延迟 400ms 再展示读取进度，避免正常毫秒级读取时闪烁。
      showTimer = setTimeout(() => {
        showTimer = null;
        shown = true;
        flush();
      }, LOG_PROGRESS_DELAY_MS);

      try {
        try {
          const listener = await listenLogReadProgress(requestId, (next) => {
            if (!active) return;
            latest = next;
            if (shown && flushTimer === null) {
              flushTimer = setTimeout(() => {
                flushTimer = null;
                flush();
              }, LOG_PROGRESS_MERGE_MS);
            }
          });
          if (!active) {
            listener();
          } else {
            unlisten = listener;
          }
        } catch {
          // 订阅不可用时静默降级，仍正常读取日志页。
        }
        if (!active) {
          throw toIpcError(new DOMException("Aborted", "AbortError"));
        }
        return await logsPage(undefined, 500, requestId);
      } catch (error) {
        throw toIpcError(error);
      } finally {
        signal.removeEventListener("abort", onAbort);
        release();
      }
    },
  });

export const logDetailQuery = (id: string) => ({
  ...ipcQuery(["logs", "detail", id], () => logsDetail(id)),
  gcTime: 0,
});
export const refreshLogQueries = (client: QueryClient) =>
  refreshQueries(client, { queryKey: ["logs"] });

export async function clearLogQueries(client: QueryClient) {
  await diagnosticsClear();
  // 取消旧结果接纳，再按清理后的文件重建摘要和正在查看的详情。
  void client.resetQueries({ queryKey: ["logs"] });
}
