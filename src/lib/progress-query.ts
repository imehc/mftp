import {
  type QueryKey,
  queryOptions,
  type UseQueryOptions,
} from "@tanstack/react-query";

import { type IpcError, toIpcError } from "~/lib/errors";

export interface ProgressQueryConfig<
  TData,
  TProgress,
  TQueryKey extends QueryKey,
> {
  queryKey: TQueryKey;
  /** 可选进度回调；省略时跳过事件订阅直接执行请求。 */
  onProgress?: (progress: TProgress | null) => void;
  /** 订阅指定 requestId 的后端进度事件并返回退订函数。 */
  subscribe: (
    requestId: string,
    receive: (progress: TProgress) => void,
  ) => Promise<() => void>;
  /** 执行主查询；有订阅时会传入 requestId。 */
  fetch: (requestId?: string) => Promise<TData>;
  /** 取消查询时的后端取消回调（可选）。 */
  onCancel?: (requestId: string) => void;
  /** 首次展示前延迟毫秒数（用于避免毫秒级请求闪烁进度文案）。 */
  delayMs?: number;
  /** 进度事件合并窗口毫秒数，默认 160ms。 */
  mergeMs?: number;
  /** 是否在收到首条事件时立即推送（仅在 delayMs 为 0 时生效）。 */
  emitFirstImmediately?: boolean;
  /** 返回 true 时绕过节流立即推送，且保留最终进度不在完成时清零。 */
  isImmediate?: (progress: TProgress) => boolean;
  /** 是否保留上次立即推送的进度直到外部刷新，避免完成态闪回。 */
  keepOnComplete?: (last: TProgress | null) => boolean;
  staleTime?: UseQueryOptions<TData, IpcError, TData, TQueryKey>["staleTime"];
}

/**
 * 统一的带后端进度事件订阅的 TanStack Query 工厂：
 * 封装 requestId 生成、AbortSignal 清理、首次延迟/节流合并及订阅失败静默降级。
 */
export function createProgressQuery<
  TData,
  TProgress,
  TQueryKey extends QueryKey,
>({
  queryKey,
  onProgress,
  subscribe,
  fetch,
  onCancel,
  delayMs = 0,
  mergeMs = 160,
  emitFirstImmediately = false,
  isImmediate,
  keepOnComplete,
  staleTime,
}: ProgressQueryConfig<TData, TProgress, TQueryKey>) {
  return queryOptions<TData, IpcError, TData, TQueryKey>({
    queryKey,
    ...(staleTime !== undefined ? { staleTime } : {}),
    queryFn: async ({ signal }) => {
      if (!onProgress && !onCancel) {
        try {
          return await fetch();
        } catch (error) {
          throw toIpcError(error);
        }
      }
      const requestId = crypto.randomUUID();
      let active = !signal.aborted;
      let unlisten: (() => void) | null = null;
      let latest: TProgress | null = null;
      let locked = false;
      let shown = delayMs <= 0;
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
        if (!active || !shown || latest === null) return;
        onProgress?.(latest);
      };

      const release = (completed = false) => {
        if (!active && !unlisten && showTimer === null && flushTimer === null) {
          return;
        }
        active = false;
        clearTimers();
        const dispose = unlisten;
        unlisten = null;
        dispose?.();
        if (!completed || !keepOnComplete?.(latest)) {
          onProgress?.(null);
        }
      };

      const onAbort = () => {
        release(false);
        onCancel?.(requestId);
      };

      signal.addEventListener("abort", onAbort, { once: true });
      if (onProgress && delayMs > 0) {
        showTimer = setTimeout(() => {
          showTimer = null;
          shown = true;
          flush();
        }, delayMs);
      }

      try {
        if (onProgress) {
          try {
            const listener = await subscribe(requestId, (next) => {
              if (!active || locked) return;
              const isFirst = latest === null;
              latest = next;
              if (isImmediate?.(next)) {
                locked = true;
                if (flushTimer !== null) {
                  clearTimeout(flushTimer);
                  flushTimer = null;
                }
                onProgress(next);
                return;
              }
              if (shown && emitFirstImmediately && isFirst) {
                onProgress(next);
                return;
              }
              if (shown && flushTimer === null) {
                flushTimer = setTimeout(() => {
                  flushTimer = null;
                  flush();
                }, mergeMs);
              }
            });
            if (!active) {
              listener();
            } else {
              unlisten = listener;
            }
          } catch {
            // 订阅不可用时静默降级，仍正常读取主查询结果。
          }
          if (!active) {
            throw toIpcError(new DOMException("Aborted", "AbortError"));
          }
        }
        const result = await fetch(requestId);
        release(true);
        return result;
      } catch (error) {
        throw toIpcError(error);
      } finally {
        signal.removeEventListener("abort", onAbort);
        release(false);
      }
    },
  });
}
