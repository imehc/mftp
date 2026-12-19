import { BoardModeMenu } from "../engine/ui/BoardModeMenu";
import { XIANGQI_GAME_ID, type XiangqiMode } from "./types";

export function XiangqiModeMenu({
  floating = false,
  onStart,
}: {
  floating?: boolean;
  onStart: (mode: XiangqiMode) => void;
}) {
  return (
    <BoardModeMenu
      gameId={XIANGQI_GAME_ID}
      red
      floating={floating}
      onStart={onStart}
    />
  );
}
