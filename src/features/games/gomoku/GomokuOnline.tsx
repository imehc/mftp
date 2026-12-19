/**
 * 联机（局域网）流程：大厅交接 + 共享对局控制器的网络对局视图接线。
 * 走法/座位时序校验、悔棋与重赛协商均由 OnlineMatchController 收口。
 */
import { useSettingsStore } from "~/store/settings";

import { BoardOnlineFlow } from "../engine/online/BoardOnlineFlow";
import type { OnlineGame } from "../engine/online/matchTypes";
import { hashString } from "../engine/online/session";
import { gomokuAudio, playFinishSound, playStoneSound } from "./audio";
import { GomokuMatchView } from "./GomokuMatch";
import { parseGomokuMove } from "./onlineProtocol";
import { createInitialGomokuState, gomokuGame } from "./rules";
import {
  GOMOKU_GAME_ID,
  type GomokuMode,
  type GomokuMove,
  type GomokuState,
} from "./types";

/** 分歧触发器，与对端的 RemoteMove.stateHash 比对。 */
function hashGomokuState(state: GomokuState): string {
  const cells = state.board
    .map((stone) => (stone === null ? "." : String(stone)))
    .join("");
  return hashString(`${cells}|${state.turnSeat}|${state.moveCount}`);
}

const GOMOKU_ONLINE: OnlineGame<GomokuState, GomokuMove, GomokuMove> = {
  game: gomokuGame,
  initialState: createInitialGomokuState,
  hash: hashGomokuState,
};

const ONLINE_MODE: GomokuMode = { kind: "online" };

export function GomokuOnlineFlow({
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
  const volume = useSettingsStore((s) => s.gamesVolume);
  return (
    <BoardOnlineFlow
      gameId={GOMOKU_GAME_ID}
      onlineGame={GOMOKU_ONLINE}
      parseMove={parseGomokuMove}
      present={(resolution) => {
        playStoneSound(volume);
        if (resolution.state.finished) playFinishSound(volume);
      }}
      onRoundCleanup={() => gomokuAudio.stop()}
      onPlayingChange={onPlayingChange}
      onLobbyExit={onLobbyExit}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
      renderMatch={({ round, session, online, onRematch }) => (
        <GomokuMatchView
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
