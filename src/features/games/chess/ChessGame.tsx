import "./chess.css";

/** 国际象棋界面外壳：顶部操作与模式切换。 */
import { Trans } from "@lingui/react/macro";

import { BoardGameShell } from "../engine/ui/BoardGameShell";
import { chessAudio } from "./audio";
import { ChessHelp } from "./ChessHelp";
import { ChessMatch } from "./ChessMatch";
import { ChessModeMenu } from "./ChessModeMenu";
import { ChessOnlineFlow } from "./ChessOnline";
import { chessSessions } from "./session";

export default function ChessGame() {
  return (
    <BoardGameShell
      title={<Trans comment="小游戏名称，标准国际象棋">国际象棋</Trans>}
      help={<ChessHelp />}
      audio={chessAudio}
      onUnlockAudio={chessAudio.unlock}
      store={chessSessions}
      renderModeMenu={(onStart, floating) => (
        <ChessModeMenu floating={floating} onStart={onStart} />
      )}
      renderOnline={({
        onPlayingChange,
        onLobbyExit,
        onExit,
        onFinishedChange,
      }) => (
        <ChessOnlineFlow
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
        <ChessMatch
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
