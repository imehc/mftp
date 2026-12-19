/** 五子棋界面外壳：顶部操作与模式切换。 */
import { Trans } from "@lingui/react/macro";

import { BoardGameShell } from "../engine/ui/BoardGameShell";
import { gomokuAudio, unlockGomokuAudio } from "./audio";
import { GomokuHelp } from "./GomokuHelp";
import { GomokuMatch } from "./GomokuMatch";
import { GomokuModeMenu } from "./GomokuModeMenu";
import { GomokuOnlineFlow } from "./GomokuOnline";
import { gomokuSessions } from "./session";

export default function GomokuGame() {
  return (
    <BoardGameShell
      title={<Trans>五子棋</Trans>}
      help={<GomokuHelp />}
      audio={gomokuAudio}
      onUnlockAudio={unlockGomokuAudio}
      store={gomokuSessions}
      renderModeMenu={(onStart, floating) => (
        <GomokuModeMenu floating={floating} onStart={onStart} />
      )}
      renderOnline={({
        onPlayingChange,
        onLobbyExit,
        onExit,
        onFinishedChange,
      }) => (
        <GomokuOnlineFlow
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
        <GomokuMatch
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
