import type {
  BilliardsPresentation,
  BilliardsState,
} from "../../billiards/types";
import type { ReplayFrame } from "../types";

export interface BilliardsReplayFeedback {
  index: number;
  decision?: {
    previous: BilliardsState;
    result: NonNullable<BilliardsPresentation["decision"]>;
  };
}

/** 放置母球或指定彩球不重新计时；只沿当前杆寻找已记录的公开选择。 */
export function billiardsReplayFeedback(
  frames: readonly ReplayFrame[],
  index: number,
): BilliardsReplayFeedback {
  const state = frames[index].positions[0] as BilliardsState;
  let first = index;
  let decision: BilliardsReplayFeedback["decision"];
  let decisionIndex = index;
  for (let cursor = index; cursor >= 0; cursor--) {
    const current = frames[cursor].positions[0] as BilliardsState;
    if (current.shotCount !== state.shotCount) break;
    first = cursor;
    const result = (
      frames[cursor].presentation as BilliardsPresentation | undefined
    )?.decision;
    if (!decision && result && cursor > 0) {
      decisionIndex = cursor;
      decision = {
        previous: frames[cursor - 1].positions[0] as BilliardsState,
        result,
      };
    }
  }
  return { index: decision ? decisionIndex : first, decision };
}
