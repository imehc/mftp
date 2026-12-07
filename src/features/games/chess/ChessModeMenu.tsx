import { Trans } from "@lingui/react/macro";

import { BoardModeMenu } from "../engine/BoardModeMenu";
import { CHESS_GAME_ID, type ChessMode } from "./types";

export function ChessModeMenu({ onStart }: { onStart(mode: ChessMode): void }) {
  return (
    <BoardModeMenu
      gameId={CHESS_GAME_ID}
      onStart={onStart}
      seatLabels={[
        <Trans key="white">先手（执白）</Trans>,
        <Trans key="black">后手（执黑）</Trans>,
      ]}
    />
  );
}
