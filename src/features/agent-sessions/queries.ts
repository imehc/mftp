import { queryOptions } from "@tanstack/react-query";

import type { AgentSessionScanProgress } from "~/bindings";
import { listenAgentSessionScan } from "~/lib/events";
import {
  agentSessionsCancel,
  agentSessionsSnapshot,
  agentSessionsStorage,
} from "~/lib/ipc";

export const agentSourcesQuery = (
  report?: (value: AgentSessionScanProgress | null) => void,
) =>
  queryOptions({
    queryKey: ["agent-sessions", "sources"],
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const requestId = crypto.randomUUID();
      let unlisten: (() => void) | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let pending: AgentSessionScanProgress | null = null;
      let closed = false;

      function close() {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        unlisten?.();
        report?.(null);
      }

      function cancel() {
        close();
        void agentSessionsCancel(requestId).catch(() => {});
      }

      signal.addEventListener("abort", cancel, { once: true });
      try {
        // 先订阅再发起扫描；快速跨来源时合并文案，监听失败仍允许正常读取快照。
        if (report) {
          unlisten = await listenAgentSessionScan(requestId, (progress) => {
            if (closed) return;
            pending = progress;
            if (timer !== undefined) return;
            timer = setTimeout(() => {
              timer = undefined;
              if (!closed) report(pending);
            }, 200);
          }).catch(() => undefined);
          if (signal.aborted) {
            unlisten?.();
            signal.throwIfAborted();
          }
        }
        return await agentSessionsSnapshot(false, requestId);
      } finally {
        signal.removeEventListener("abort", cancel);
        close();
      }
    },
  });

export const agentStorageQuery = (generation: string, enabled = true) =>
  queryOptions({
    queryKey: ["agent-sessions", "storage", generation],
    enabled: enabled && !!generation,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const requestId = crypto.randomUUID();

      const cancel = () => {
        void agentSessionsCancel(requestId).catch(() => {});
      };

      signal.addEventListener("abort", cancel, { once: true });
      try {
        return await agentSessionsStorage(generation, requestId);
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    },
  });
