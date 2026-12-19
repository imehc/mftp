/**
 * 联机（局域网）流程：大厅交接 + 共享对局控制器的网络对局视图接线。
 * 棋盘规格通过游戏 id（go-9 / go-13 / go-19）协商，使双方总能构建完全一致的初始局面。
 */
import { useSettingsStore } from "~/store/settings";

import { BoardOnlineFlow } from "../engine/online/BoardOnlineFlow";
import type { OnlineGame } from "../engine/online/matchTypes";
import { hashString } from "../engine/online/session";
import {
  goAudio,
  playCaptureSound,
  playFinishSound,
  playStoneSound,
} from "./audio";
import { GoMatchView } from "./GoMatch";
import { goMoveParser } from "./onlineProtocol";
import { createInitialGoState, goGame } from "./rules";
import {
  type BoardSize,
  GO_GAME_ID,
  type GoMove,
  type GoPresentation,
  type GoState,
} from "./types";

/** 分歧触发器，与对端的 RemoteMove.stateHash 比对。 */
function hashGoState(state: GoState): string {
  const cells = state.board
    .map((stone) => (stone === null ? "." : String(stone)))
    .join("");
  return hashString(
    `${cells}|${state.turnSeat}|${state.moveCount}|${state.koPoint}|${state.consecutivePasses}|${hashString(state.positionHistory.join("|"))}`,
  );
}

// 定义按棋盘规格固定于模块级：其身份变化不得重建对局控制器。
const GO_ONLINE: Record<
  BoardSize,
  OnlineGame<GoState, GoMove, GoPresentation>
> = {
  9: {
    game: goGame,
    initialState: () => createInitialGoState(9),
    hash: hashGoState,
  },
  13: {
    game: goGame,
    initialState: () => createInitialGoState(13),
    hash: hashGoState,
  },
  19: {
    game: goGame,
    initialState: () => createInitialGoState(19),
    hash: hashGoState,
  },
};

export function GoOnlineFlow({
  boardSize,
  onPlayingChange,
  onLobbyExit,
  onExit,
  onFinishedChange,
}: {
  boardSize: BoardSize;
  onPlayingChange: (playing: boolean) => void;
  onLobbyExit?: () => void;
  onExit: () => void;
  onFinishedChange: (finished: boolean) => void;
}) {
  const volume = useSettingsStore((s) => s.gamesVolume);
  return (
    <BoardOnlineFlow
      gameId={`${GO_GAME_ID}-${boardSize}`}
      onlineGame={GO_ONLINE[boardSize]}
      parseMove={goMoveParser(boardSize)}
      present={(resolution) => {
        if (resolution.presentation.captured.length > 0)
          playCaptureSound(volume);
        else playStoneSound(volume);
        if (resolution.state.finished) playFinishSound(volume);
      }}
      onRoundCleanup={() => goAudio.stop()}
      onPlayingChange={onPlayingChange}
      onLobbyExit={onLobbyExit}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
      renderMatch={({ round, session, online, onRematch }) => (
        <GoMatchView
          key={round}
          mode={{ kind: "online", boardSize }}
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
