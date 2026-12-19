import { z } from "zod";

import {
  boardModeSchema,
  checkpointSchema,
  countSchema,
  seatSchema,
} from "../engine/storage/checkpoint-schema";
import type { XiangqiState } from "./types";
import { BOARD_COLS, BOARD_ROWS, XIANGQI_GAME_ID } from "./types";

const indexSchema = countSchema.max(BOARD_ROWS * BOARD_COLS - 1);
const pieceSchema = z.strictObject({
  side: seatSchema,
  kind: z.enum([
    "general",
    "advisor",
    "elephant",
    "horse",
    "rook",
    "cannon",
    "soldier",
  ]),
});
export const xiangqiStateSchema: z.ZodType<XiangqiState> = z.strictObject({
  board: z.array(pieceSchema.nullable()).length(BOARD_ROWS * BOARD_COLS),
  turnSeat: seatSchema,
  winnerSeat: seatSchema.nullable(),
  finished: z.boolean(),
  resultReason: z
    .enum([
      "general-captured",
      "checkmate",
      "stalemate",
      "repetition",
      "no-capture",
    ])
    .nullable(),
  moveCount: countSchema,
  halfmoveClock: countSchema,
  positionCounts: z.record(z.string(), countSchema),
  lastMove: z.strictObject({ from: indexSchema, to: indexSchema }).nullable(),
  lastCaptured: pieceSchema.nullable(),
  inCheck: z.boolean(),
});

export const xiangqiCheckpointSchema = checkpointSchema(
  XIANGQI_GAME_ID,
  boardModeSchema,
  xiangqiStateSchema,
).refine((checkpoint) =>
  checkpoint.history.every((state, index) => state.moveCount === index),
);
