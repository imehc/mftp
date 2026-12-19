import type {
  BilliardsHistoryPayload,
  BilliardsMode,
  BilliardsState,
} from "../billiards/types";
import type { ChessState } from "../chess/types";
import { useGamesHistoryStore } from "../engine/storage/history";
import type { GoState } from "../go/types";
import type { JunqiView } from "../junqi/view-types";
import type { ReversiState } from "../reversi/types";
import type { XiangqiState } from "../xiangqi/types";
import type { ReplayGameId } from "./types";

/** 结果摘要与录制同处规则边界，切页或表现取消也不会漏掉终局。 */
export function recordFinishedMatch(
  id: string,
  gameId: ReplayGameId,
  observation: unknown,
  mode: unknown,
  localSeat: number,
) {
  const configuration = mode as { kind: string; difficulty?: string };
  const state = observation as {
    winnerSeat: number | null;
    moveCount?: number;
    ply?: number;
  };
  let payload: unknown = {
    mode: configuration.kind,
    difficulty: configuration.difficulty,
    winnerSeat: state.winnerSeat,
    moves: state.moveCount ?? state.ply,
    localSeat: configuration.kind === "hotseat" ? undefined : localSeat,
  };
  if (gameId === "go") {
    const go = observation as GoState;
    payload = {
      ...(payload as object),
      boardSize: go.boardSize,
      score: go.finalScore ?? undefined,
    };
  } else if (gameId === "reversi") {
    const reversi = observation as ReversiState;
    payload = {
      ...(payload as object),
      black: reversi.board.filter((stone) => stone === 0).length,
      white: reversi.board.filter((stone) => stone === 1).length,
    };
  } else if (gameId === "xiangqi") {
    payload = {
      ...(payload as object),
      reason: (observation as XiangqiState).resultReason,
    };
  } else if (gameId === "chess") {
    payload = {
      ...(payload as object),
      result: (observation as ChessState).result,
    };
  } else if (gameId === "junqi") {
    const view = (observation as { view: JunqiView }).view;
    payload = {
      mode: configuration.kind,
      winner: view.winner,
      variant: view.variant,
      localSide: view.viewerSide,
      reason: view.reason,
      moves: view.ply,
    };
  } else if (gameId === "billiards") {
    const balls = observation as BilliardsState;
    const billiardsMode = mode as BilliardsMode;
    payload = {
      version: 2,
      discipline: billiardsMode.discipline ?? "eight-ball",
      mode: billiardsMode.kind,
      difficulty:
        billiardsMode.kind === "ai" ? billiardsMode.difficulty : undefined,
      winnerSeat: balls.winnerSeat,
      shots: balls.shotCount,
      fouls: balls.foulCounts,
      reds:
        billiardsMode.discipline === "snooker" ? billiardsMode.reds : undefined,
      scores: balls.variant === "snooker" ? balls.scores : undefined,
      highestBreaks:
        balls.variant === "snooker" ? balls.highestBreaks : undefined,
    } satisfies BilliardsHistoryPayload;
  }
  try {
    useGamesHistoryStore
      .getState()
      .addRecord({ id, gameId, payload, finishedAt: Date.now() });
  } catch {
    // Zustand 先更新内存；本地摘要存储不可用时，不让规则循环误判为对局失败。
  }
}
