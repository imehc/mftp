import { lazy, useState } from "react";

import type { BilliardsState } from "../../billiards/types";
import type { ReplayGameId } from "../types";

const Gomoku = lazy(() =>
  import("../../gomoku/GomokuHelp").then((m) => ({ default: m.GomokuHelp })),
);
const Go = lazy(() =>
  import("../../go/GoHelp").then((m) => ({ default: m.GoHelp })),
);
const Reversi = lazy(() =>
  import("../../reversi/ReversiHelp").then((m) => ({ default: m.ReversiHelp })),
);
const Xiangqi = lazy(() =>
  import("../../xiangqi/XiangqiHelp").then((m) => ({ default: m.XiangqiHelp })),
);
const Chess = lazy(() =>
  import("../../chess/ChessHelp").then((m) => ({ default: m.ChessHelp })),
);
const Junqi = lazy(() =>
  import("../../junqi/ui/JunqiHelp").then((m) => ({ default: m.JunqiHelp })),
);
const Billiards = lazy(() =>
  import("../../billiards/ui/BilliardsHelp").then((m) => ({
    default: m.BilliardsHelp,
  })),
);
const Puzzle = lazy(() =>
  import("../../sliding-puzzle/SlidingPuzzleHelp").then((m) => ({
    default: m.SlidingPuzzleHelp,
  })),
);
const Cube = lazy(() =>
  import("../../magic-cube/MagicCubeHelp").then((m) => ({
    default: m.MagicCubeHelp,
  })),
);

export function ReplayHelp({
  gameId,
  position,
}: {
  gameId: ReplayGameId;
  position: unknown;
}) {
  const [open, setOpen] = useState(false);
  switch (gameId) {
    case "gomoku":
      return <Gomoku />;
    case "go":
      return <Go />;
    case "reversi":
      return <Reversi />;
    case "xiangqi":
      return <Xiangqi />;
    case "chess":
      return <Chess />;
    case "sliding-puzzle":
      return (
        <Puzzle
          open={open}
          onOpenChange={setOpen}
          size={(position as { size: 3 | 4 | 5 }).size}
        />
      );
    case "junqi":
      return (
        <Junqi
          variant={
            (position as { view: { variant: "open" | "hidden" | "flip" } }).view
              .variant
          }
        />
      );
    case "billiards": {
      const state = position as BilliardsState;
      return (
        <Billiards
          discipline={
            state.variant === "practice"
              ? (state.discipline ?? "eight-ball")
              : state.variant
          }
        />
      );
    }
    case "magic-cube":
      return <Cube open={open} onOpenChange={setOpen} />;
  }
}
