/**
 * 联机（局域网）流程：大厅交接 + 共享对局控制器的网络对局视图接线。
 * 走法/座位时序校验、悔棋与重赛协商均由 OnlineMatchController 收口。
 */
import { Trans } from "@lingui/react/macro";

import { useSettingsStore } from "~/store/settings";

import { BoardOnlineFlow } from "../engine/online/BoardOnlineFlow";
import { chessAudio, playChessMove } from "./audio";
import { ChessMatchView } from "./ChessMatch";
import { CHESS_ONLINE, parseChessMove } from "./onlineProtocol";
import { CHESS_GAME_ID, type ChessMode } from "./types";

const ONLINE_MODE: ChessMode = { kind: "online" };

export function ChessOnlineFlow({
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
      gameId={CHESS_GAME_ID}
      onlineGame={CHESS_ONLINE}
      parseMove={parseChessMove}
      present={(resolution) => {
        playChessMove(volume, !!resolution.state.result);
      }}
      undoInformation={
        <Trans>
          同意后将回到对方最近一次走棋之前，同时恢复当时的易位、吃过路兵和重复局面记录。
        </Trans>
      }
      onRoundCleanup={() => chessAudio.stop()}
      onPlayingChange={onPlayingChange}
      onLobbyExit={onLobbyExit}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
      renderMatch={({ round, session, online, onRematch }) => (
        <ChessMatchView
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
