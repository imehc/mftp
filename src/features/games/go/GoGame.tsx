/** 围棋界面外壳：顶部操作与模式切换。 */
import { Trans } from "@lingui/react/macro";

import { BoardGameShell } from "../engine/ui/BoardGameShell";
import { goAudio, unlockGoAudio } from "./audio";
import { GoHelp } from "./GoHelp";
import { GoMatch } from "./GoMatch";
import { GoModeMenu } from "./GoModeMenu";
import { GoOnlineFlow } from "./GoOnline";
import { goSessions } from "./session";

export default function GoGame() {
  return (
    <BoardGameShell
      title={<Trans>围棋</Trans>}
      help={<GoHelp />}
      audio={goAudio}
      onUnlockAudio={unlockGoAudio}
      store={goSessions}
      renderModeMenu={(onStart, floating) => (
        <GoModeMenu floating={floating} onStart={onStart} />
      )}
      renderOnline={({
        mode,
        onPlayingChange,
        onLobbyExit,
        onExit,
        onFinishedChange,
      }) => (
        <GoOnlineFlow
          boardSize={mode.boardSize}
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
        <GoMatch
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
