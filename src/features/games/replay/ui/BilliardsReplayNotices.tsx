import { Trans } from "@lingui/react/macro";

import { LightNoticeStack } from "~/components/LightNotice";

import { foulFeedback } from "../../billiards/rules/foul-feedback";
import type { BilliardsMode, BilliardsState } from "../../billiards/types";
import { FoulSummary } from "../../billiards/ui/BilliardsFoulFeedback";
import { seatName } from "../../billiards/ui/BilliardsScore";
import {
  type BilliardsReplayFeedback,
  billiardsReplayFeedback,
} from "../adapters/billiards-feedback";
import type { ReplayFrame } from "../types";

function DecisionResult({
  decision,
  mode,
}: {
  decision: NonNullable<BilliardsReplayFeedback["decision"]>;
  mode: BilliardsMode;
}) {
  const { previous, result } = decision;
  const player = seatName(mode, result.seat);
  const pending =
    previous.variant === "nine-ball" || previous.variant === "snooker"
      ? previous.decision
      : null;
  const other = seatName(
    mode,
    pending && "shooter" in pending ? pending.shooter : 1 - result.seat,
  );
  switch (result.choice) {
    case "accept":
      return pending?.kind === "black-choice" ? (
        <Trans comment="斯诺克回放已确认的同分黑球先打选择，player 为选择者">
          {player}选择先打。
        </Trans>
      ) : (
        <Trans comment="台球回放已确认的接打选择，player 为选择者">
          {player}选择接打。
        </Trans>
      );
    case "return":
      return previous.variant === "snooker" && pending?.kind === "foul" ? (
        <Trans comment="斯诺克回放选择结果，player 为选择者，other 为犯规后被要求重打者">
          {player}要求{other}从当前球位重打。
        </Trans>
      ) : (
        <Trans comment="九球或同分黑球回放的已确认选择，other 为下一位击球者">
          {player}选择由{other}击球。
        </Trans>
      );
    case "replace":
      return (
        <Trans comment="斯诺克回放已接受的恢复原位请求，可能仍需确认漏击警告">
          {player}要求恢复原位重打。
        </Trans>
      );
    case "anywhere":
      return (
        <Trans comment="六红球斯诺克回放，player 已选择获得全台手中球">
          {player}选择全台手中球。
        </Trans>
      );
    case "acknowledge":
      return pending?.kind === "foul" && pending.warning === "three-miss" ? (
        <Trans comment="斯诺克回放确认三次漏击警告后，规则已恢复球位，other 为重打者">
          {player}已确认警告，恢复原位，由{other}重打。
        </Trans>
      ) : (
        <Trans comment="台球回放中的已确认警告，player 是确认者">
          {player}已确认警告。
        </Trans>
      );
    case "rerack":
      return (
        <Trans comment="九球回放中的僵持协商结果，player 为接受者">
          {player}同意重摆。
        </Trans>
      );
    case "decline":
      return (
        <Trans comment="九球回放中的僵持协商结果，player 拒绝重摆">
          {player}选择继续当前球局。
        </Trans>
      );
  }
}

function ruleEffect({
  state,
  mode,
}: {
  state: BilliardsState;
  mode: BilliardsMode;
}) {
  if (state.finished) {
    const winner =
      state.winnerSeat === null ? null : seatName(mode, state.winnerSeat);
    return winner !== null && state.lastOutcome?.foul ? (
      <Trans comment="台球回放犯规后的终局结果，winner 为实际获胜者">
        {winner}获胜。
      </Trans>
    ) : null;
  }
  const pending =
    state.variant === "nine-ball" || state.variant === "snooker"
      ? state.decision
      : null;
  if (pending) {
    const player = seatName(mode, pending.seat);
    if (pending.kind === "warning")
      return (
        <Trans comment="九球回放的两犯警告，player 为被警告者">
          {player}已连续两次犯规，再次连续犯规将判负。
        </Trans>
      );
    if (pending.kind === "foul" && pending.warning) {
      const offender = seatName(mode, pending.shooter);
      return pending.warning === "three-miss" ? (
        <Trans comment="斯诺克回放警告，offender 为连续漏击者">
          {offender}可整球直击却连续两次漏击，再次原位漏击将判负。
        </Trans>
      ) : (
        <Trans comment="六红球斯诺克回放警告，offender 为连续漏击者">
          {offender}已原位连续漏击四次。
        </Trans>
      );
    }
    if (
      pending.kind === "foul" &&
      state.variant === "snooker" &&
      state.lastScore?.miss
    )
      return (
        <Trans comment="斯诺克回放中的漏击判罚，player 为选择接打方式的人">
          本杆判为漏击，等待{player}选择接打方式。
        </Trans>
      );
    return pending.kind === "stalemate" ? (
      <Trans comment="九球回放在当时尚待完成的重摆协商，只读状态">
        等待{player}决定是否重摆。
      </Trans>
    ) : (
      <Trans comment="台球回放在当时尚待完成的规则选择，只读状态">
        等待{player}选择接打方式。
      </Trans>
    );
  }
  if (!state.ballInHand || !state.lastOutcome?.foul) return null;
  const player = seatName(mode, state.turnSeat);
  return state.variant === "snooker" ? (
    state.placementRegion === "d" ? (
      <Trans comment="斯诺克回放犯规后的手中球权利，不提示用户操作">
        {player}获得 D 区手中球。
      </Trans>
    ) : (
      <Trans comment="斯诺克回放犯规后的手中球权利，不提示用户操作">
        {player}获得全台手中球。
      </Trans>
    )
  ) : (
    <Trans comment="八球或九球回放犯规后的自由球权利，不提示用户操作">
      {player}获得自由球。
    </Trans>
  );
}

/** 只消费当前已结算的局面；轨迹播放中不提前显示下一杆的判罚。 */
export function BilliardsReplayNotices({
  frames,
  index,
  elapsed,
  starts,
  playing,
  motion,
  seekVersion,
  mode,
}: {
  frames: readonly ReplayFrame[];
  index: number;
  elapsed: number;
  starts: readonly number[];
  playing: boolean;
  motion: boolean;
  seekVersion: number;
  mode: BilliardsMode;
}) {
  const state = frames[index].positions[0] as BilliardsState;
  const event = billiardsReplayFeedback(frames, index);
  const foul = foulFeedback(state);
  const effect =
    event.decision?.result.choice === "anywhere"
      ? null
      : ruleEffect({ state, mode });
  if (motion) return null;
  const key = `${event.index}:${seekVersion}`;
  return (
    <LightNoticeStack
      key={key}
      visible={!playing || elapsed - starts[event.index] < 3}
      notices={[
        foul
          ? {
              id: `foul:${key}`,
              message: <FoulSummary feedback={foul} mode={mode} />,
            }
          : null,
        event.decision || effect
          ? {
              id: `rule:${key}`,
              message: (
                <>
                  {event.decision ? (
                    <DecisionResult decision={event.decision} mode={mode} />
                  ) : null}
                  {event.decision && effect ? " · " : null}
                  {effect}
                </>
              ),
            }
          : null,
      ]}
    />
  );
}
