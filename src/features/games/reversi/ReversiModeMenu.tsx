import { BoardModeMenu } from "../engine/ui/BoardModeMenu";
import { REVERSI_GAME_ID, type ReversiMode } from "./types";

export function ReversiModeMenu({
  floating = false,
  onStart,
}: {
  floating?: boolean;
  onStart: (mode: ReversiMode) => void;
}) {
  return (
    <BoardModeMenu
      gameId={REVERSI_GAME_ID}
      floating={floating}
      onStart={onStart}
    />
  );
}
