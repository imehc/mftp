import { BoardModeMenu } from "../engine/BoardModeMenu";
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
