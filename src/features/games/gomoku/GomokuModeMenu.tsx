import { BoardModeMenu } from "../engine/BoardModeMenu";
import type { GomokuMode } from "./types";

export function GomokuModeMenu({
  onStart,
}: {
  onStart(mode: GomokuMode): void;
}) {
  return <BoardModeMenu gameId="gomoku" onStart={onStart} />;
}
