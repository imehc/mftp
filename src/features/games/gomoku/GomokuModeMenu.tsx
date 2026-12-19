import { BoardModeMenu } from "../engine/ui/BoardModeMenu";
import type { GomokuMode } from "./types";

export function GomokuModeMenu({
  floating = false,
  onStart,
}: {
  floating?: boolean;
  onStart(mode: GomokuMode): void;
}) {
  return (
    <BoardModeMenu gameId="gomoku" floating={floating} onStart={onStart} />
  );
}
