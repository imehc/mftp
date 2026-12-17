import { z } from "zod";

import { billiardsStateSchema } from "../../billiards/checkpoint";
import {
  applyNineBallAction,
  nineBallSeat,
} from "../../billiards/rules/nine-ball";
import { snookerSeat } from "../../billiards/rules/snooker";
import { applySnookerAction } from "../../billiards/rules/snooker-actions";
import type { BilliardsState } from "../../billiards/types";

export const billiardsDecisionSchema = z.strictObject({
  seat: z.number().int().min(0).max(1),
  choice: z.enum([
    "accept",
    "return",
    "acknowledge",
    "rerack",
    "decline",
    "replace",
    "anywhere",
  ]),
});

/** 在读取边界验证公开选择与前后局面一致，播放器不提交任何操作。 */
export function validBilliardsDecision(
  previous: BilliardsState | undefined,
  current: BilliardsState,
  value: unknown,
): boolean {
  const parsed = billiardsDecisionSchema.safeParse(value);
  if (!parsed.success || !previous || previous.variant !== current.variant)
    return false;
  const { seat, choice } = parsed.data;
  try {
    const move = { type: "decision" as const, choice };
    const expected =
      previous.variant === "snooker" && snookerSeat(previous) === seat
        ? applySnookerAction(previous, move)
        : previous.variant === "nine-ball" && nineBallSeat(previous) === seat
          ? applyNineBallAction(previous, move)
          : null;
    return (
      expected !== null &&
      // 重摆重新创建对象，先规范字段顺序，避免同一局面因序列化顺序不同而被拒绝。
      JSON.stringify(billiardsStateSchema.parse(expected)) ===
        JSON.stringify(billiardsStateSchema.parse(current))
    );
  } catch {
    return false;
  }
}
