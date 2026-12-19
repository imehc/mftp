import type { GameHistoryRecord } from "../engine/storage/history";

export interface GameStatsSummary {
  total: number;
  wins: number;
  decided: number;
  winRate: number | null;
  replayable: number;
  bestElapsedMs: number | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

/** 从持久化历史记录聚合统计指标（兼容旧记录与受损负载）。 */
export function computeGameStats(
  records: readonly GameHistoryRecord[],
): GameStatsSummary {
  let wins = 0;
  let decided = 0;
  let replayable = 0;
  let bestElapsedMs: number | null = null;

  for (const record of records) {
    if (record.replay === "ready") replayable += 1;
    const payload = asRecord(record.payload);
    if (!payload) continue;

    if (record.gameId === "magic-cube" || record.gameId === "sliding-puzzle") {
      const elapsed = payload.elapsedMs;
      if (
        typeof elapsed === "number" &&
        Number.isFinite(elapsed) &&
        elapsed > 0 &&
        payload.assisted !== true
      ) {
        bestElapsedMs =
          bestElapsedMs === null ? elapsed : Math.min(bestElapsedMs, elapsed);
      }
      continue;
    }

    const mode = payload.mode;
    if (mode === "practice" || mode === "hotseat") continue;

    if (record.gameId === "junqi") {
      const winner = payload.winner;
      const localSide = payload.localSide;
      if (
        (winner === 0 || winner === 1) &&
        (localSide === 0 || localSide === 1)
      ) {
        decided += 1;
        if (winner === localSide) wins += 1;
      }
      continue;
    }

    const winnerSeat = payload.winnerSeat;
    if (winnerSeat === 0 || winnerSeat === 1) {
      const localSeat =
        payload.localSeat === 0 || payload.localSeat === 1
          ? payload.localSeat
          : 0;
      decided += 1;
      if (winnerSeat === localSeat) wins += 1;
    }
  }

  return {
    total: records.length,
    wins,
    decided,
    winRate: decided > 0 ? Math.round((wins / decided) * 100) : null,
    replayable,
    bestElapsedMs,
  };
}
