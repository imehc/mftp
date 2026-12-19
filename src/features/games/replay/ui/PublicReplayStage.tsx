import { lazy } from "react";

import type { ChessState } from "../../chess/types";
import { useBoardAccentColor } from "../../engine/render/use-board-accent";
import type { GoState } from "../../go/types";
import type { GomokuState } from "../../gomoku/types";
import type { ReversiState } from "../../reversi/types";
import type { XiangqiState } from "../../xiangqi/types";
import type { ReplayGameId } from "../types";

const Gomoku = lazy(() =>
  import("../../gomoku/GomokuStage").then((module) => ({
    default: module.GomokuStage,
  })),
);
const Go = lazy(() =>
  import("../../go/GoStage").then((module) => ({ default: module.GoStage })),
);
const Reversi = lazy(() =>
  import("../../reversi/ReversiStage").then((module) => ({
    default: module.ReversiStage,
  })),
);
const Xiangqi = lazy(() =>
  import("../../xiangqi/XiangqiStage").then((module) => ({
    default: module.XiangqiStage,
  })),
);
const Chess = lazy(() =>
  import("../../chess/ChessStage").then((module) => ({
    default: module.ChessStage,
  })),
);

const ignore = () => {};

export default function PublicReplayStage({
  gameId,
  position,
  animate,
  flipped,
}: {
  gameId: ReplayGameId;
  position: unknown;
  animate: boolean;
  flipped: boolean;
}) {
  const accent = useBoardAccentColor();
  if (gameId === "gomoku") {
    const state = position as GomokuState;
    return (
      <Gomoku
        {...state}
        ghostSeat={state.turnSeat}
        animate={animate}
        interactive={false}
        onPlay={ignore}
      />
    );
  }
  if (gameId === "go") {
    const state = position as GoState;
    return (
      <Go
        {...state}
        ghostSeat={state.turnSeat}
        legalPoints={[]}
        animate={animate}
        interactive={false}
        onPlay={ignore}
      />
    );
  }
  if (gameId === "reversi")
    return (
      <Reversi
        state={position as ReversiState}
        animate={animate}
        notice={null}
        onlineNotice={null}
        interactive={false}
        onPlay={ignore}
      />
    );
  if (gameId === "xiangqi")
    return (
      <Xiangqi
        {...(position as XiangqiState)}
        flipped={flipped}
        animate={animate}
        legalMoves={[]}
        interactive={false}
        onPlay={ignore}
      />
    );
  return (
    <Chess
      state={position as ChessState}
      animate={animate}
      flipped={flipped}
      view="top"
      selected={null}
      focus={null}
      targets={[]}
      accent={accent}
      labels={null}
      interactive={false}
      onSquare={ignore}
      onDrop={ignore}
      onBusy={ignore}
    />
  );
}
