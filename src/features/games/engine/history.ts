/**
 * 各游戏共享的持久化对局历史。每个游戏结束时记录一段自描述
 * 负载，并自行渲染其历史列表；本 store 只负责存储、排序与上限。
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

export const MAX_RECORDS_PER_GAME = 50;

export interface GameHistoryRecord<P = unknown> {
  id: string;
  gameId: string;
  /** 结束时的墙上时钟时间（Date.now）——仅用于展示，不是游戏状态。 */
  finishedAt: number;
  payload: P;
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
                records: normalizeGameHistory([record, ...state.records]),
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

export function useGameHistory<P>(gameId: string): GameHistoryRecord<P>[] {
  return useGamesHistoryStore((s) => s.records).filter(
    (r): r is GameHistoryRecord<P> => r.gameId === gameId,
  );
}
