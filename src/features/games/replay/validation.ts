import { z } from "zod";

import { frontendError } from "~/lib/errors";

import type { BilliardsPresentation, BilliardsState } from "../billiards/types";
import type { CubeState } from "../magic-cube/types";
import type { ReplayDocument } from "./types";

const time = z.number().min(0).max(120);
const ball = z.number().int().min(0).max(22);
const coordinate = z.number().min(-10).max(10);
const presentationSchema = z
  .strictObject({
    decision: z.unknown().optional(),
    frames: z
      .array(
        z.strictObject({
          t: time,
          balls: z.array(z.number()).max(66),
        }),
      )
      .max(30_000),
    events: z
      .array(
        z.discriminatedUnion("type", [
          z.strictObject({
            type: z.literal("ball-ball"),
            t: time,
            a: ball,
            b: ball,
            impact: z.number().nonnegative(),
          }),
          z.strictObject({
            type: z.literal("cushion"),
            t: time,
            ball,
            impact: z.number().nonnegative(),
          }),
          z.strictObject({
            type: z.literal("pocket"),
            t: time,
            ball,
            pocket: z.number().int().min(0).max(5),
            x: coordinate,
            y: coordinate,
            vx: coordinate,
            vy: coordinate,
          }),
        ]),
      )
      .max(30_000),
  })
  .refine(
    (value) =>
      value.frames.every(
        (frame, i) =>
          frame.balls.length % 3 === 0 &&
          (i === 0 || frame.t >= value.frames[i - 1].t) &&
          frame.balls.every((v, j) =>
            j % 3 === 0
              ? Number.isInteger(v) && v >= 0 && v <= 22
              : Math.abs(v) <= 10,
          ),
      ) &&
      value.events.every(
        (event, i) => i === 0 || event.t >= value.events[i - 1].t,
      ),
  );

/** 仅加载选中游戏的校验器；历史摘要页不提前载入各游戏规则与舞台。 */
export async function validateReplay(
  record: ReplayDocument,
): Promise<ReplayDocument> {
  let schema: z.ZodType;
  let checkTransition: (index: number) => boolean = () => true;
  let finished = (value: unknown): boolean =>
    (value as { finished: boolean }).finished;
  switch (record.gameId) {
    case "gomoku":
      schema = (await import("../gomoku/checkpoint")).gomokuStateSchema;
      break;
    case "go":
      schema = (await import("../go/checkpoint")).goStateSchema;
      break;
    case "reversi":
      schema = (await import("../reversi/checkpoint")).reversiStateSchema;
      break;
    case "xiangqi":
      schema = (await import("../xiangqi/checkpoint")).xiangqiStateSchema;
      break;
    case "chess": {
      const { Chess } = await import("chess.js");
      schema = (await import("../chess/checkpoint")).chessStateSchema.refine(
        (state) => {
          try {
            new Chess(state.fen);
            return true;
          } catch {
            return false;
          }
        },
      );
      finished = (value) =>
        (value as { result: string | null }).result !== null;
      break;
    }
    case "junqi":
      schema = z.strictObject({
        view: (await import("../junqi/online/online-protocol")).junqiViewSchema,
      });
      finished = (value) =>
        (value as { view: { phase: string } }).view.phase === "finished";
      break;
    case "billiards": {
      schema = (await import("../billiards/checkpoint")).billiardsStateSchema;
      const { validBilliardsDecision } =
        await import("./adapters/billiards-decision");
      checkTransition = (index) => {
        const current = record.frames[index].positions[0] as BilliardsState;
        const trajectory = record.frames[index].presentation as
          BilliardsPresentation | undefined;
        if (index === 0)
          return current.shotCount === 0 && trajectory?.decision === undefined;
        const previous = record.frames[index - 1]
          .positions[0] as BilliardsState;
        const difference = current.shotCount - previous.shotCount;
        if (trajectory?.decision !== undefined)
          return validBilliardsDecision(previous, current, trajectory.decision);
        // 九球重摆会清零杆数；旧归档也按真实规则核对，不补写选择表现。
        if (
          difference < 0 &&
          previous.variant === "nine-ball" &&
          previous.decision?.kind === "stalemate"
        )
          return validBilliardsDecision(previous, current, {
            seat: previous.decision.seat,
            choice: "rerack",
          });
        return (
          difference === 0 || (difference === 1 && !!trajectory?.frames?.length)
        );
      };
      break;
    }
    case "sliding-puzzle":
      schema = (await import("../sliding-puzzle/checkpoint")).boardSchema;
      finished = (value) =>
        (value as { tiles: number[] }).tiles.every(
          (tile, i, tiles) => tile === (i + 1) % tiles.length,
        );
      break;
    case "magic-cube": {
      const { cubeStateSchema, cubeMoveSchema } =
        await import("../magic-cube/checkpoint");
      schema = cubeStateSchema;
      const { isSolved, applyMove } = await import("../magic-cube/engine");
      finished = (value) => isSolved(value as Parameters<typeof isSolved>[0]);
      checkTransition = (index) => {
        if (index === 0) return true;
        const move = cubeMoveSchema.safeParse(
          record.frames[index].presentation,
        );
        const previous = record.frames[index - 1].positions[0] as CubeState;
        return (
          move.success &&
          move.data.layer < previous.order &&
          JSON.stringify(applyMove(previous, move.data)) ===
            JSON.stringify(record.frames[index].positions[0])
        );
      };
      break;
    }
  }
  if (
    !record.complete ||
    record.finishedAt === null ||
    record.rulesVersion !== 1
  )
    throw frontendError(
      "games:replay_invalid",
      "Unsupported or unfinished replay",
    );
  for (const [index, frame] of record.frames.entries()) {
    for (const [view, position] of frame.positions.entries()) {
      const parsed = schema.safeParse(position);
      if (!parsed.success || finished(position) !== frame.finished)
        throw frontendError("games:replay_invalid", "Invalid replay position");
      frame.positions[view] = parsed.data;
    }
    if (!checkTransition(index))
      throw frontendError("games:replay_invalid", "Invalid replay transition");
    if (
      record.gameId === "billiards" &&
      frame.presentation !== undefined &&
      !presentationSchema.safeParse(frame.presentation).success
    )
      throw frontendError(
        "games:replay_invalid",
        "Invalid billiards trajectory",
      );
  }
  if (record.frames.slice(0, -1).some((frame) => frame.finished))
    throw frontendError(
      "games:replay_invalid",
      "Replay continues after the result",
    );
  return record;
}
