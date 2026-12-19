import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type {
  AgentSessionAction,
  AgentSessionPage,
  AgentSessionQueryProgress,
  AgentSessionScanProgress,
  AgentSessionSummary,
  SessionAgent,
} from "~/bindings";
import { toIpcError } from "~/lib/errors";
import { listenAgentSessionQuery } from "~/lib/events";
import {
  agentSessionMutate,
  agentSessionsCancel,
  agentSessionsQuery,
  agentSessionsSnapshot,
} from "~/lib/ipc";
import { queryScopeGuard } from "~/lib/query-client";

import { sessionDateBounds, type SessionDateRange } from "./date-range";
import { agentSourcesQuery, agentStorageQuery } from "./queries";

const SEARCH_PROGRESS_DELAY_MS = 400;
const SEARCH_PROGRESS_MERGE_MS = 160;

export function useAgentSessions() {
  const client = useQueryClient();
  const [progress, setProgress] = useState<AgentSessionScanProgress | null>(
    null,
  );
  const sources = useQuery(agentSourcesQuery(setProgress));
  const [requestedAgent, setAgent] = useState<SessionAgent | "all">("all");
  const [archive, setArchive] = useState<"all" | "active" | "archived">("all");
  const [sort, setSort] = useState<"updated" | "size">("updated");
  const [minBytes, setMinBytes] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [range, setRange] = useState<SessionDateRange>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [position, setPosition] = useState({ filter: "", offset: 0 });
  const [outcome, setOutcome] = useState<{
    identity: string;
    criteria: string;
    filter: string;
    page: AgentSessionPage | null;
    error: ReturnType<typeof toIpcError> | null;
  } | null>(null);
  const [queryProgress, setQueryProgress] = useState<{
    identity: string;
    progress: AgentSessionQueryProgress;
  } | null>(null);
  const [selection, setSelection] = useState<{
    filter: string;
    session: AgentSessionSummary | null;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<ReturnType<
    typeof toIpcError
  > | null>(null);
  const [mutatingKey, setMutatingKey] = useState<string | null>(null);
  const refreshRequest = useRef<string | null>(null);
  const mutatingRef = useRef(false);
  const mounted = useRef(true);
  const bounds = sessionDateBounds(range, from, to, new Date(), month);
  const snapshot =
    sources.data ?? (sources.isPending ? progress?.preview : null);
  const updating = !!snapshot && !sources.data;
  const generation = snapshot?.generation ?? "";
  // 扫描期间可提前选中来源，完成后移除确认为空的分类。
  const agent =
    requestedAgent !== "all" &&
    snapshot?.complete &&
    !snapshot.sources.some(
      (source) => source.agent === requestedAgent && source.count > 0,
    )
      ? "all"
      : requestedAgent;
  const criteria = JSON.stringify([
    agent,
    archive,
    sort,
    minBytes,
    debounced,
    bounds.from,
    bounds.to,
    bounds.valid,
  ]);
  const filterIdentity = JSON.stringify([generation, criteria]);
  const offset = position.filter === filterIdentity ? position.offset : 0;
  const identity = JSON.stringify([filterIdentity, offset, retry]);
  const current = outcome?.identity === identity ? outcome : null;
  const page = outcome?.criteria === criteria ? outcome.page : null;
  const chosen = selection?.filter === criteria ? selection.session : null;
  const selected = chosen
    ? (page?.items.find((item) => item.key === chosen.key) ?? chosen)
    : null;
  const storage = useQuery(
    agentStorageQuery(generation, !updating && page?.generation === generation),
  );
  const error = current?.error ?? null;
  const busy = !!generation && bounds.valid && !current;
  const searchProgress =
    busy && debounced && queryProgress?.identity === identity
      ? queryProgress.progress
      : null;

  function setOffset(value: number) {
    setPosition({ filter: filterIdentity, offset: value });
  }

  function setSelected(session: AgentSessionSummary | null) {
    setSelection({ filter: criteria, session });
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!generation || !bounds.valid) return;
    let active = true;
    const requestId = crypto.randomUUID();
    const input = {
      generation,
      agent: agent === "all" ? null : agent,
      archived: archive === "all" ? null : archive === "archived",
      sort,
      minBytes,
      search: debounced,
      from: bounds.from,
      to: bounds.to,
      offset,
      limit: 100,
    };
    let unlisten: (() => void) | null = null;
    let latest: AgentSessionQueryProgress | null = null;
    let shown = false;
    let showTimer: ReturnType<typeof setTimeout> | null = null;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const clearProgressTimers = () => {
      if (showTimer !== null) {
        clearTimeout(showTimer);
        showTimer = null;
      }
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
    };

    const flushProgress = () => {
      if (!active || !shown || !latest) return;
      setQueryProgress({ identity, progress: latest });
    };

    const releaseProgress = () => {
      clearProgressTimers();
      const dispose = unlisten;
      unlisten = null;
      dispose?.();
    };

    const runQuery = () => {
      // 文本查询保持显式控制；关键词、匹配片段和原始对话不进入 Query 缓存。
      void agentSessionsQuery(input, requestId)
        .then((result) => {
          if (active)
            setOutcome((previous) => {
              const earlier =
                offset > 0 && previous?.filter === filterIdentity
                  ? previous.page
                  : null;
              return {
                identity,
                criteria,
                filter: filterIdentity,
                page: earlier
                  ? {
                      ...result,
                      items: [
                        ...new Map(
                          [...earlier.items, ...result.items].map((item) => [
                            item.key,
                            item,
                          ]),
                        ).values(),
                      ],
                      complete: earlier.complete && result.complete,
                      issues: [
                        ...new Map(
                          [...earlier.issues, ...result.issues].map((issue) => [
                            issue.path + ":" + issue.error.code,
                            issue,
                          ]),
                        ).values(),
                      ],
                    }
                  : result,
                error: null,
              };
            });
        })
        .catch((failure) => {
          if (active)
            setOutcome((previous) => ({
              identity,
              criteria,
              filter: filterIdentity,
              page: previous?.filter === filterIdentity ? previous.page : null,
              error: toIpcError(failure),
            }));
        })
        .finally(() => {
          releaseProgress();
        });
    };

    if (debounced) {
      // 延迟 400ms 再展示扫描计数，避免快速检索时闪烁。
      showTimer = setTimeout(() => {
        showTimer = null;
        shown = true;
        flushProgress();
      }, SEARCH_PROGRESS_DELAY_MS);
      void (async () => {
        try {
          const listener = await listenAgentSessionQuery(requestId, (next) => {
            if (!active) return;
            latest = next;
            if (shown && flushTimer === null) {
              flushTimer = setTimeout(() => {
                flushTimer = null;
                flushProgress();
              }, SEARCH_PROGRESS_MERGE_MS);
            }
          });
          if (!active) {
            listener();
            return;
          }
          unlisten = listener;
        } catch {
          // 订阅不可用时静默降级，仍正常执行全文检索。
        }
        if (!active) return;
        runQuery();
      })();
    } else {
      runQuery();
    }

    return () => {
      active = false;
      releaseProgress();
      void agentSessionsCancel(requestId).catch(() => {});
    };
  }, [
    generation,
    agent,
    archive,
    sort,
    minBytes,
    debounced,
    bounds.from,
    bounds.to,
    bounds.valid,
    offset,
    identity,
    criteria,
    filterIdentity,
  ]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (refreshRequest.current)
        void agentSessionsCancel(refreshRequest.current).catch(() => {});
    };
  }, []);

  async function refresh() {
    if (refreshRequest.current || mutatingRef.current) return;
    const requestId = crypto.randomUUID();
    refreshRequest.current = requestId;
    setRefreshing(true);
    setRefreshError(null);
    const currentScope = queryScopeGuard(client, "agent-sessions");
    try {
      const snapshot = await agentSessionsSnapshot(true, requestId);
      if (mounted.current && currentScope()) {
        setSelected(null);
        setAgent((selected) =>
          selected === "all" ||
          snapshot.sources.some(
            (source) => source.agent === selected && source.count > 0,
          )
            ? selected
            : "all",
        );
        client.setQueryData(agentSourcesQuery().queryKey, snapshot);
      }
    } catch (failure) {
      if (mounted.current) setRefreshError(toIpcError(failure));
    } finally {
      refreshRequest.current = null;
      if (mounted.current) setRefreshing(false);
    }
  }

  async function mutateSession(
    session: AgentSessionSummary,
    action: AgentSessionAction,
  ) {
    if (!generation || mutatingRef.current || refreshRequest.current) return;
    mutatingRef.current = true;
    setMutatingKey(session.key);
    const currentScope = queryScopeGuard(client, "agent-sessions");
    try {
      const result = await agentSessionMutate(generation, session.key, action);
      if (!mounted.current || !currentScope()) return;
      if (action === "delete") {
        setSelection((previous) =>
          previous?.session?.key === session.key ? null : previous,
        );
      } else {
        const nextArchived = action === "archive";
        const staysVisible =
          archive === "all" || (archive === "archived") === nextArchived;
        if (!staysVisible || !result.sessionKey) {
          setSelection((previous) =>
            previous?.session?.key === session.key ? null : previous,
          );
        } else {
          const nextKey = result.sessionKey;
          setSelection((previous) =>
            previous?.session?.key === session.key
              ? {
                  filter: criteria,
                  session: {
                    ...session,
                    key: nextKey,
                    archived: nextArchived,
                    actions: {
                      archive: false,
                      unarchive: false,
                      delete: session.actions?.delete ?? false,
                    },
                  },
                }
              : previous,
          );
        }
      }
      setAgent((selectedAgent) =>
        selectedAgent === "all" ||
        result.snapshot.sources.some(
          (source) => source.agent === selectedAgent && source.count > 0,
        )
          ? selectedAgent
          : "all",
      );
      client.setQueryData(agentSourcesQuery().queryKey, result.snapshot);
    } finally {
      mutatingRef.current = false;
      if (mounted.current) setMutatingKey(null);
    }
  }

  function clearFilters() {
    setAgent("all");
    setArchive("all");
    setSort("updated");
    setMinBytes(null);
    setSearch("");
    setRange("all");
    setFrom("");
    setTo("");
  }

  return {
    sources,
    snapshot,
    updating,
    criteria,
    progress: sources.isPending ? progress : null,
    storage,
    agent,
    setAgent,
    archive,
    setArchive,
    sort,
    setSort,
    minBytes,
    setMinBytes,
    search,
    setSearch,
    range,
    setRange,
    from,
    setFrom,
    to,
    setTo,
    month,
    setMonth,
    bounds,
    page,
    error,
    selected,
    setSelected,
    offset,
    setOffset,
    filterIdentity,
    loadMore: () => {
      if (!busy && !error && page?.nextOffset != null)
        setOffset(page.nextOffset);
    },
    refresh,
    refreshing,
    refreshError,
    mutatingKey,
    mutateSession,
    clearFilters,
    filtered:
      agent !== "all" ||
      !!search ||
      range !== "all" ||
      archive !== "all" ||
      minBytes !== null,
    busy,
    searchProgress,
    retry: () => setRetry((value) => value + 1),
  };
}
