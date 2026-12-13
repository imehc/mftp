/**
 * 联机（局域网）流程：大厅交接 + 共享对局控制器的网络对局视图接线。
 * 走法/座位时序校验、悔棋与重赛协商均由 OnlineMatchController 收口。
 */
import { Trans } from "@lingui/react/macro";

import { useSettingsStore } from "~/store/settings";

import { BoardOnlineFlow } from "../engine/online/BoardOnlineFlow";
import { playFinishSound, playStoneSound, reversiAudio } from "./audio";
import { parseReversiMove, REVERSI_ONLINE } from "./onlineProtocol";
import { ReversiMatchView } from "./ReversiMatch";
import { REVERSI_GAME_ID, type ReversiMode } from "./types";

const ONLINE_MODE: ReversiMode = { kind: "online" };

export function ReversiOnlineFlow({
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
      gameId={REVERSI_GAME_ID}
      onlineGame={REVERSI_ONLINE}
      parseMove={parseReversiMove}
      present={(resolution) => {
        playStoneSound(volume);
        if (resolution.state.finished) playFinishSound(volume);
      }}
      undoInformation={
        <Trans>同意后将回到对方最近一次落子之前，并撤回此后的所有翻子。</Trans>
      }
      onRoundCleanup={() => reversiAudio.stop()}
      onPlayingChange={onPlayingChange}
      onLobbyExit={onLobbyExit}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
      renderMatch={({ round, session, online, onRematch }) => (
        <ReversiMatchView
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
