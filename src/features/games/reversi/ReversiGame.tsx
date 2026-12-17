/** 黑白棋界面外壳：顶部操作与模式切换。 */
import { Trans } from "@lingui/react/macro";

import { BoardGameShell } from "../engine/ui/BoardGameShell";
import { reversiAudio, unlockReversiAudio } from "./audio";
import { ReversiHelp } from "./ReversiHelp";
import { ReversiMatch } from "./ReversiMatch";
import { ReversiModeMenu } from "./ReversiModeMenu";
import { ReversiOnlineFlow } from "./ReversiOnline";
import { reversiSessions } from "./session";

export default function ReversiGame() {
  return (
    <BoardGameShell
      title={<Trans comment="小游戏名称，标准八乘八翻转棋">黑白棋</Trans>}
      help={<ReversiHelp />}
      audio={reversiAudio}
      onUnlockAudio={unlockReversiAudio}
      store={reversiSessions}
      renderModeMenu={(onStart, floating) => (
        <ReversiModeMenu floating={floating} onStart={onStart} />
      )}
      renderOnline={({
        onPlayingChange,
        onLobbyExit,
        onExit,
        onFinishedChange,
      }) => (
        <ReversiOnlineFlow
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
        <ReversiMatch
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
