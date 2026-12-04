import type { XiangqiPiece } from "./types";

export const PIECE_SYMBOL: Record<
  number,
  Record<XiangqiPiece["kind"], string>
> = {
  0: {
    general: "帅",
    advisor: "仕",
    elephant: "相",
    horse: "马",
    rook: "车",
    cannon: "炮",
    soldier: "兵",
  },
  1: {
    general: "将",
    advisor: "士",
    elephant: "象",
    horse: "马",
    rook: "车",
    cannon: "炮",
    soldier: "卒",
  },
};
