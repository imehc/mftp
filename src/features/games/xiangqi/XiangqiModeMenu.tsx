import { BoardModeMenu } from "../engine/BoardModeMenu";
import { XIANGQI_GAME_ID, type XiangqiMode } from "./types";

export function XiangqiModeMenu({
  onStart,
}: {
  onStart: (mode: XiangqiMode) => void;
}) {
  return <BoardModeMenu gameId={XIANGQI_GAME_ID} red onStart={onStart} />;
}
