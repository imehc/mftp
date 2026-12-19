import { queryOptions } from "@tanstack/react-query";

import type {
  AgentSessionScanProgress,
  AgentSessionsSnapshot,
} from "~/bindings";
import { listenAgentSessionScan } from "~/lib/events";
import {
  agentSessionsCancel,
  agentSessionsSnapshot,
  agentSessionsStorage,
} from "~/lib/ipc";
import { createProgressQuery } from "~/lib/progress-query";

export const agentSourcesQuery = (
  report?: (value: AgentSessionScanProgress | null) => void,
) =>
  createProgressQuery<
    AgentSessionsSnapshot,
    AgentSessionScanProgress,
    readonly ["agent-sessions", "sources"]
  >({
    queryKey: ["agent-sessions", "sources"] as const,
    staleTime: Infinity,
    onProgress: report,
    subscribe: listenAgentSessionScan,
    fetch: (requestId) =>
      agentSessionsSnapshot(false, requestId ?? crypto.randomUUID()),
    onCancel: (requestId) => {
      void agentSessionsCancel(requestId).catch(() => {});
    },
    mergeMs: 200,
    isImmediate: (progress) => Boolean(progress.preview),
    keepOnComplete: (last) => Boolean(last?.preview),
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
