/**
 * 各游戏共享的持久化对局历史。每个游戏结束时记录一段自描述
 * 负载，并自行渲染其历史列表；本 store 只负责存储、排序与上限。
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { frontendError } from "~/lib/errors";
import { clearQueryData } from "~/lib/query-client";

import { replayRepository } from "../../replay/repository";
import type { ReplayAvailability } from "../../replay/types";

export const MAX_RECORDS_PER_GAME = 50;

export interface GameHistoryRecord<P = unknown> {
  id: string;
  gameId: string;
  /** 结束时的墙上时钟时间（Date.now）——仅用于展示，不是游戏状态。 */
  finishedAt: number;
  payload: P;
  replay?: ReplayAvailability;
}

interface GamesHistoryState {
  records: GameHistoryRecord[];
  addRecord: (record: GameHistoryRecord) => void;
  clearGame: (gameId: string) => void;
  clearAll: () => void;
}

/** 迁移与新增共用排序、去重和分游戏上限，避免一种游戏挤掉另一种。 */
export function normalizeGameHistory(records: unknown): GameHistoryRecord[] {
  if (!Array.isArray(records)) return [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  return records
    .filter(
      (record): record is GameHistoryRecord =>
        record !== null &&
        typeof record === "object" &&
        typeof record.id === "string" &&
        typeof record.gameId === "string" &&
        typeof record.finishedAt === "number" &&
        Number.isFinite(record.finishedAt) &&
        Math.abs(record.finishedAt) <= 8.64e15,
    )
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .filter((record) => {
      const count = counts.get(record.gameId) ?? 0;
      if (seen.has(record.id) || count >= MAX_RECORDS_PER_GAME) return false;
      seen.add(record.id);
      counts.set(record.gameId, count + 1);
      return true;
    });
}

export const useGamesHistoryStore = create<GamesHistoryState>()(
  persist(
    (set) => ({
      records: [],
      addRecord: (record) =>
        set((state) =>
          state.records.some((entry) => entry.id === record.id)
            ? state
            : {
                records: normalizeGameHistory([
                  {
                    ...record,
                    replay: replayRepository.status(record.id) ?? record.replay,
                  },
                  ...state.records,
                ]),
              },
        ),
      clearGame: (gameId) =>
        set((state) => ({
          records: state.records.filter((r) => r.gameId !== gameId),
        })),
      clearAll: () => set({ records: [] }),
    }),
    {
      name: "mftp-games-history",
      version: 2,
      migrate: (persisted) => ({
        records: normalizeGameHistory(
          (persisted as { records?: unknown } | null)?.records,
        ),
      }),
      merge: (persisted, current) => ({
        ...current,
        records: normalizeGameHistory(
          (persisted as { records?: unknown } | null)?.records,
        ),
      }),
    },
  ),
);

replayRepository.subscribe((id, replay) => {
  if (
    !useGamesHistoryStore.getState().records.some((record) => record.id === id)
  )
    return;
  useGamesHistoryStore.setState((state) => ({
    records: state.records.map((record) =>
      record.id === id ? { ...record, replay } : record,
    ),
  }));
});

// 清空、上限淘汰共用同一删除边界；先推进代次，再排队删除附件。
useGamesHistoryStore.subscribe((state, previous) => {
  const retained = new Set(state.records.map((record) => record.id));
  const removed = previous.records
    .filter((record) => !retained.has(record.id))
    .map((record) => record.id);
  if (removed.length) void replayRepository.remove(removed).catch(() => {});
});

// 启动后核对孤立附件；清理失败保留数据，下一次启动再核对。
queueMicrotask(() => {
  if (typeof indexedDB === "undefined") return;
  void replayRepository
    .reconcile(
      useGamesHistoryStore.getState().records.map((record) => record.id),
    )
    .catch(() => {});
});

export function useGameHistory<P>(gameId: string): GameHistoryRecord<P>[] {
  return useGamesHistoryStore((s) => s.records).filter(
    (r): r is GameHistoryRecord<P> => r.gameId === gameId,
  );
}

export async function clearGameHistoryWithReplays(
  gameId?: string,
): Promise<void> {
  const ids = useGamesHistoryStore
    .getState()
    .records.filter((record) => !gameId || record.gameId === gameId)
    .map((record) => record.id);
  try {
    await replayRepository.remove(ids);
  } catch {
    throw frontendError("games:replay_delete", "Replay deletion failed");
  }
  const removed = new Set(ids);
  useGamesHistoryStore.setState((state) => ({
    records: state.records.filter((record) => !removed.has(record.id)),
  }));
  clearQueryData(["game-replay"]);
}
