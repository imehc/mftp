import { queryOptions } from "@tanstack/react-query";
import { getVersion } from "@tauri-apps/api/app";

import type { AppDataUsage, AppDataUsageProgress } from "~/bindings";
import { type IpcError, toIpcError } from "~/lib/errors";
import { listenAppDataUsage } from "~/lib/events";
import { appDataUsage } from "~/lib/ipc";
import { ipcQuery } from "~/lib/query-client";

import { readEnvironment } from "./environment";

export const usageQuery = (
  report?: (progress: AppDataUsageProgress | null) => void,
) =>
  queryOptions<AppDataUsage, IpcError>({
    queryKey: ["about", "usage"],
    queryFn: async ({ signal }) => {
      const requestId = crypto.randomUUID();
      let unlisten: (() => void) | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let pending: AppDataUsageProgress | null = null;
      let closed = false;

      function close() {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        unlisten?.();
        report?.(null);
      }

      signal.addEventListener("abort", close, { once: true });
      try {
        // 先订阅再发起统计，监听失败仍允许正常读取结果。
        if (report) {
          unlisten = await listenAppDataUsage(requestId, (progress) => {
            if (closed) return;
            const first = pending === null;
            pending = progress;
            if (first) {
              report(progress);
              return;
            }
            if (timer !== undefined) return;
            timer = setTimeout(() => {
              timer = undefined;
              if (!closed) report(pending);
            }, 160);
          }).catch(() => undefined);
          if (signal.aborted) {
            close();
            signal.throwIfAborted();
          }
        }
        return await appDataUsage(requestId);
      } catch (error) {
        throw toIpcError(error);
      } finally {
        signal.removeEventListener("abort", close);
        close();
      }
    },
  });

export const versionQuery = () => ({
  ...ipcQuery(["about", "version"], getVersion),
  staleTime: Infinity,
});

export const environmentQuery = () => ({
  ...ipcQuery(["about", "environment"], readEnvironment),
  staleTime: Infinity,
});
