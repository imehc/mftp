import { z } from "zod";

import {
  boardModeSchema,
  checkpointSchema,
  countSchema,
  seatSchema,
} from "../engine/storage/checkpoint-schema";
import type { GomokuState } from "./types";
import { BOARD_SIZE, GOMOKU_GAME_ID } from "./types";

const coordinate = countSchema.max(BOARD_SIZE - 1);
export const gomokuStateSchema: z.ZodType<GomokuState> = z.strictObject({
  board: z.array(seatSchema.nullable()).length(BOARD_SIZE * BOARD_SIZE),
  turnSeat: seatSchema,
  winnerSeat: seatSchema.nullable(),
  winningLine: z.array(countSchema.max(BOARD_SIZE * BOARD_SIZE - 1)).max(5),
  finished: z.boolean(),
  moveCount: countSchema.max(BOARD_SIZE * BOARD_SIZE),
  lastMove: z.strictObject({ row: coordinate, col: coordinate }).nullable(),
});

const modeSchema = boardModeSchema;
const legacySchema = checkpointSchema(
  GOMOKU_GAME_ID,
  boardModeSchema,
  gomokuStateSchema,
);
const currentSchema = checkpointSchema(
  GOMOKU_GAME_ID,
  modeSchema,
  gomokuStateSchema,
  2,
);
export const gomokuCheckpointSchema = z
  .union([legacySchema, currentSchema])
  .transform((checkpoint) => ({ ...checkpoint, version: 2 }))
  .refine((checkpoint) =>
    checkpoint.history.every((state, index) => state.moveCount === index),
  );
