import type { QueryClient } from "@tanstack/react-query";

import type { LogPage, LogReadProgress } from "~/bindings";
import { listenLogReadProgress } from "~/lib/events";
import { diagnosticsClear, logsDetail, logsPage } from "~/lib/ipc";
import { createProgressQuery } from "~/lib/progress-query";
import { ipcQuery } from "~/lib/query-client";
import { refreshQueries } from "~/lib/query-invalidation";

const LOG_PROGRESS_DELAY_MS = 400;
const LOG_PROGRESS_MERGE_MS = 160;

export const logPageKey = ["logs", "page"] as const;

export const logPageQuery = (
  onProgress?: (progress: LogReadProgress | null) => void,
) =>
  createProgressQuery<LogPage, LogReadProgress, typeof logPageKey>({
    queryKey: logPageKey,
    onProgress,
    subscribe: listenLogReadProgress,
    fetch: (requestId) => logsPage(undefined, 500, requestId),
    delayMs: LOG_PROGRESS_DELAY_MS,
    mergeMs: LOG_PROGRESS_MERGE_MS,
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
