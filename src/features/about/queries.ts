import { getVersion } from "@tauri-apps/api/app";

import type { AppDataUsage, AppDataUsageProgress } from "~/bindings";
import { listenAppDataUsage } from "~/lib/events";
import { appDataUsage } from "~/lib/ipc";
import { createProgressQuery } from "~/lib/progress-query";
import { ipcQuery } from "~/lib/query-client";

import { readEnvironment } from "./environment";

export const usageQuery = (
  report?: (progress: AppDataUsageProgress | null) => void,
) =>
  createProgressQuery<
    AppDataUsage,
    AppDataUsageProgress,
    readonly ["about", "usage"]
  >({
    queryKey: ["about", "usage"] as const,
    onProgress: report,
    subscribe: listenAppDataUsage,
    fetch: (requestId) => appDataUsage(requestId ?? crypto.randomUUID()),
    emitFirstImmediately: true,
    mergeMs: 160,
  });

export const versionQuery = () => ({
  ...ipcQuery(["about", "version"], getVersion),
  staleTime: Infinity,
});

export const environmentQuery = () => ({
  ...ipcQuery(["about", "environment"], readEnvironment),
  staleTime: Infinity,
});
