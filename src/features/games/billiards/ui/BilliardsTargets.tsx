import { Plural, Trans } from "@lingui/react/macro";
import { cn } from "cn";

import { lowestBall } from "../rules/nine-ball";
import { ballGroup, type BilliardsState, type EightBallState } from "../types";
import { BallIcon, BallTray } from "./BilliardsScore";
import { BilliardsTargetMotion } from "./BilliardsTargetMotion";

/** 球组是持续决策信息，窄屏也完整呈现，不退化为只显示数量。 */
export function BilliardsTargets({ state }: { state: BilliardsState }) {
  if (state.variant === "snooker") return null;
  return (
    <BilliardsTargetMotion key={state.variant} sequence={state.shotCount}>
      <TargetsContent state={state} />
    </BilliardsTargetMotion>
  );
}

function TargetsContent({
  state,
}: {
  state: Exclude<BilliardsState, { variant: "snooker" }>;
}) {
  if (state.variant === "nine-ball") {
    const target = lowestBall(state);
    const remaining = state.balls.filter(
      (ball) => ball.id !== 0 && !ball.potted,
    ).length;
    return (
      <div className="billiards-nine-targets mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <Trans comment="九球必须首先击中的最小编号球">目标</Trans>
          {target !== null ? (
            <BallIcon id={target} potted={false} equipment="american-nine" />
          ) : (
            <Trans>清台</Trans>
          )}
        </span>
        <span className="border-border text-muted-foreground shrink-0 border-l pl-2 whitespace-nowrap tabular-nums">
          <Plural
            comment="九球台面上双方共用的剩余球数，不属于任意玩家；后接完整剩余球列"
            value={remaining}
            one="台面剩余 # 球"
            other="台面剩余 # 球"
          />
        </span>
        {remaining > 0 ? (
          <BallTray
            state={state}
            motion
            compact
            ids={state.balls
              .filter((ball) => ball.id > 0 && !ball.potted)
              .map((ball) => ball.id)
              .sort((a, b) => a - b)}
          />
        ) : null}
      </div>
    );
  }
  if (state.openTable)
    return (
      <div className="flex items-center justify-center">
        <BallTray
          state={state}
          motion
          compact
          ids={state.balls
            .filter((ball) => ball.id !== 0 && ball.id !== 8 && !ball.potted)
            .map((ball) => ball.id)
            .sort((a, b) => a - b)}
        />
      </div>
    );
  return (
    <div className="grid grid-cols-2 items-start gap-3 text-xs">
      <GroupTargets state={state} seat={0} />
      <GroupTargets state={state} seat={1} />
    </div>
  );
}

function GroupTargets({
  state,
  seat,
}: {
  state: EightBallState;
  seat: number;
}) {
  const group = state.groups[seat];
  const ids = state.balls
    .filter((ball) => ballGroup(ball.id) === group && !ball.potted)
    .map((ball) => ball.id)
    .sort((a, b) => a - b);
  const remaining = state.balls.filter(
    (ball) => ballGroup(ball.id) === group && !ball.potted,
  ).length;
  return (
    <div
      data-ball-group={group}
      className={cn(
        "flex min-w-0 flex-col gap-1",
        seat === 1 && "items-end text-right",
      )}
    >
      {remaining > 0 ? (
        <BallTray
          state={state}
          motion
          compact
          ids={ids}
          align={seat === 1 ? "end" : "start"}
        />
      ) : group ? (
        <span className="inline-flex items-center gap-1">
          <Trans comment="八球清完本组之后，下一目标为黑八">目标</Trans>
          <BallIcon
            id={8}
            motionId={`target-${seat}`}
            potted={state.balls.find((ball) => ball.id === 8)?.potted ?? false}
          />
        </span>
      ) : null}
    </div>
  );
}
