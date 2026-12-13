/**
 * 局域网中国象棋流程：大厅交接 + 共享对局控制器的网络对局视图接线。
 * 走法时序与悔棋/重赛协商由 OnlineMatchController 收口。
 */
import { useSettingsStore } from "~/store/settings";

import { BoardOnlineFlow } from "../engine/online/BoardOnlineFlow";
import type { OnlineGame } from "../engine/online/matchTypes";
import { hashString } from "../engine/online/session";
import {
  playCheckSound,
  playFinishSound,
  playMoveSound,
  xiangqiAudio,
} from "./audio";
import { parseXiangqiMove } from "./onlineProtocol";
import { createInitialXiangqiState, xiangqiGame } from "./rules";
import {
  XIANGQI_GAME_ID,
  type XiangqiMode,
  type XiangqiMove,
  type XiangqiPresentation,
  type XiangqiState,
} from "./types";
import { XiangqiMatchView } from "./XiangqiMatch";

/** 分歧触发器，与对端的 RemoteMove.stateHash 比对。 */
function hashXiangqiState(state: XiangqiState): string {
  const board = state.board
    .map((piece) => (piece ? `${piece.side}:${piece.kind}` : "."))
    .join(",");
  const repetitions = Object.entries(state.positionCounts)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([position, count]) => `${position}:${count}`)
    .join(";");
  return hashString(
    `${board}|${state.turnSeat}|${state.moveCount}|${state.halfmoveClock}|${Number(state.inCheck)}|${Number(state.finished)}|${state.winnerSeat ?? "-"}|${state.resultReason ?? "-"}|${hashString(repetitions)}`,
  );
}

const XIANGQI_ONLINE: OnlineGame<
  XiangqiState,
  XiangqiMove,
  XiangqiPresentation
> = {
  game: xiangqiGame,
  initialState: createInitialXiangqiState,
  hash: hashXiangqiState,
};

const ONLINE_MODE: XiangqiMode = { kind: "online" };

export function XiangqiOnlineFlow({
  onPlayingChange,
  onLobbyExit,
  onExit,
  onFinishedChange,
}: {
  onPlayingChange: (playing: boolean) => void;
  onLobbyExit?: () => void;
  onExit: () => void;
  onFinishedChange: (finished: boolean) => void;
}) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  return (
    <BoardOnlineFlow
      gameId={XIANGQI_GAME_ID}
      onlineGame={XIANGQI_ONLINE}
      parseMove={parseXiangqiMove}
      present={(resolution) => {
        playMoveSound(volume, resolution.presentation.captured !== null);
        if (resolution.state.resultReason === "checkmate") {
          playCheckSound(volume, true);
        } else if (resolution.state.inCheck) {
          playCheckSound(volume);
        } else if (resolution.state.finished) {
          playFinishSound(volume);
        }
      }}
      onRoundCleanup={() => xiangqiAudio.stop()}
      onPlayingChange={onPlayingChange}
      onLobbyExit={onLobbyExit}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
      renderMatch={({ round, session, online, onRematch }) => (
        <XiangqiMatchView
          key={round}
          mode={ONLINE_MODE}
          session={session}
          online={online}
          onRematch={onRematch}
          onExit={onExit}
          onFinishedChange={onFinishedChange}
        />
      )}
    />
  );
}
