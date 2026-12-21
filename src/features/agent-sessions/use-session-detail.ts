import { useEffect, useRef, useState } from "react";

import type { AgentSessionDetail, AgentSessionSummary } from "~/bindings";
import { toIpcError } from "~/lib/errors";
import { agentSessionDetail, agentSessionsCancel } from "~/lib/ipc";

const PAGE_SIZE = 100;
const WINDOW_SIZE = 400;

type DetailState = {
  identity: string;
  result: AgentSessionDetail | null;
  error: ReturnType<typeof toIpcError> | null;
  firstOffset: number;
  loadingMore: boolean;
};

export function useSessionDetail(
  session: AgentSessionSummary,
  generation: string,
  onlyChat: boolean,
) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<DetailState | null>(null);
  const request = useRef<string | null>(null);
  const epoch = useRef(0);
  const matchIndex = session.matchIndex;
  const identity = JSON.stringify([
    generation,
    session.key,
    matchIndex,
    onlyChat,
    retry,
  ]);
  const current = state?.identity === identity ? state : null;
  const result = current?.result ?? null;
  const error = current?.error ?? null;
  const loadingMore = current?.loadingMore ?? false;
  const firstOffset = current?.firstOffset ?? 0;

  useEffect(() => {
    const requestEpoch = ++epoch.current;
    const requestId = crypto.randomUUID();
    request.current = requestId;
    void agentSessionDetail(
      generation,
      session.key,
      null,
      onlyChat,
      matchIndex,
      requestId,
    )
      .then((page) => {
        if (epoch.current === requestEpoch)
          setState({
            identity,
            result: page,
            error: null,
            firstOffset: page.offset,
            loadingMore: false,
          });
      })
      .catch((failure) => {
        if (epoch.current === requestEpoch)
          setState({
            identity,
            result: null,
            error: toIpcError(failure),
            firstOffset: 0,
            loadingMore: false,
          });
      })
      .finally(() => {
        if (request.current === requestId) request.current = null;
      });
    return () => {
      epoch.current += 1;
      if (request.current)
        void agentSessionsCancel(request.current).catch(() => {});
    };
  }, [generation, session.key, matchIndex, onlyChat, retry, identity]);

  async function load(earlier: boolean) {
    if (!result || request.current || (earlier && firstOffset === 0)) return;
    const offset = earlier
      ? Math.max(0, firstOffset - PAGE_SIZE)
      : result.nextOffset;
    if (offset === null) return;
    const requestEpoch = epoch.current;
    const requestId = crypto.randomUUID();
    request.current = requestId;
    setState((previous) =>
      previous?.identity === identity
        ? { ...previous, loadingMore: true, error: null }
        : previous,
    );
    try {
      const page = await agentSessionDetail(
        generation,
        session.key,
        offset,
        onlyChat,
        matchIndex,
        requestId,
      );
      if (epoch.current !== requestEpoch) return;
      const all = [
        ...(earlier ? page.messages : result.messages),
        ...(earlier ? result.messages : page.messages),
      ];
      const unique = [
        ...new Map(all.map((message) => [message.index, message])).values(),
      ].sort((a, b) => a.index - b.index);
      // 保持一个有界阅读窗口；分页与裁剪都基于过滤后的可见消息。
      const messages =
        unique.length > WINDOW_SIZE
          ? earlier
            ? unique.slice(0, WINDOW_SIZE)
            : unique.slice(-WINDOW_SIZE)
          : unique;
      const end = earlier
        ? page.offset + messages.length
        : page.offset + page.messages.length;
      const start = earlier ? page.offset : end - messages.length;
      setState((previous) =>
        previous?.identity === identity
          ? {
              ...previous,
              result: {
                ...page,
                messages,
                offset: start,
                // 向前翻页裁掉尾部时，后续游标须回到裁掉的位置，避免跳过记录。
                nextOffset: earlier
                  ? end < page.total
                    ? end
                    : null
                  : page.nextOffset,
              },
              firstOffset: start,
              error: null,
              loadingMore: false,
            }
          : previous,
      );
    } catch (failure) {
      if (epoch.current === requestEpoch)
        setState((previous) =>
          previous?.identity === identity
            ? {
                ...previous,
                error: toIpcError(failure),
                loadingMore: false,
              }
            : previous,
        );
    } finally {
      if (request.current === requestId) request.current = null;
    }
  }

  return {
    result,
    error,
    busy: !result && !error,
    loadingMore,
    firstOffset,
    loadEarlier: () => load(true),
    loadMore: () => load(false),
    retry: () => setRetry((value) => value + 1),
  };
}
