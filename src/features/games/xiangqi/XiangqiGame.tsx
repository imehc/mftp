import { Trans } from "@lingui/react/macro";

import { BoardGameShell } from "../engine/ui/BoardGameShell";
import { unlockXiangqiAudio, xiangqiAudio } from "./audio";
import { xiangqiSessions } from "./session";
import { XiangqiHelp } from "./XiangqiHelp";
import { XiangqiMatch } from "./XiangqiMatch";
import { XiangqiModeMenu } from "./XiangqiModeMenu";
import { XiangqiOnlineFlow } from "./XiangqiOnline";

export default function XiangqiGame() {
  return (
    <BoardGameShell
      title={<Trans>中国象棋</Trans>}
      help={<XiangqiHelp />}
      audio={xiangqiAudio}
      onUnlockAudio={unlockXiangqiAudio}
      store={xiangqiSessions}
      renderModeMenu={(onStart, floating) => (
        <XiangqiModeMenu floating={floating} onStart={onStart} />
      )}
      renderOnline={({
        onPlayingChange,
        onLobbyExit,
        onExit,
        onFinishedChange,
      }) => (
        <XiangqiOnlineFlow
          onPlayingChange={onPlayingChange}
          onLobbyExit={onLobbyExit}
          onExit={onExit}
          onFinishedChange={onFinishedChange}
        />
      )}
      renderMatch={({
        mode,
        setupOverlay,
        onRematch,
        onExit,
        onFinishedChange,
      }) => (
        <XiangqiMatch
          mode={mode}
          setupOverlay={setupOverlay}
          onRematch={onRematch}
          onExit={onExit}
          onFinishedChange={onFinishedChange}
        />
      )}
    />
  );
}
