/** 对局页比分条：按玩法切换练习、斯诺克、九球与八球的计分呈现。 */
import { Plural, Trans } from "@lingui/react/macro";

import { GameDisplayBar } from "../../engine/ui/GameToolbar";
import type { BilliardsMatchContext } from "../billiards-match-view-types";
import { BilliardsMatchScore } from "./BilliardsMatchScore";
import { BallTray, seatName } from "./BilliardsScore";
import { BilliardsTargets } from "./BilliardsTargets";

export function BilliardsScoreBar({
  match,
  aiThinking,
  desktop,
}: {
  match: BilliardsMatchContext;
  /** AI 回合进行中：对应座位徽章显示旋转指示。 */
  aiThinking: boolean;
  /** 桌面端才在练习分支展示球托盘，移动端由球桌自身表达。 */
  desktop: boolean;
}) {
  const { mode, state, snapshot } = match;
  const remaining = state.balls.filter(
    (ball) => !ball.potted && ball.id !== 0,
  ).length;
  const winnerSeatLabel =
    snapshot.winnerSeat !== null ? seatName(mode, snapshot.winnerSeat) : "";
  if (mode.kind !== "practice") {
    return (
      <GameDisplayBar className="billiards-score text-xs">
        <div
          className="billiards-summary flex w-full min-w-0 flex-col gap-1"
          data-match
          data-variant={state.variant}
          data-finished={state.finished}
        >
          <BilliardsMatchScore match={match} aiThinking={aiThinking} />
          {state.finished ? (
            <p
              aria-live="polite"
              className="text-primary text-center text-xs font-semibold"
            >
              {snapshot.winnerSeat !== null ? (
                <Trans>{winnerSeatLabel} 获胜</Trans>
              ) : (
                <Trans>对局结束</Trans>
              )}
            </p>
          ) : state.variant === "eight-ball" ? (
            <BilliardsTargets state={state} />
          ) : null}
        </div>
      </GameDisplayBar>
    );
  }
  return (
    <GameDisplayBar className="billiards-score text-xs">
      <div className="billiards-summary w-full min-w-0">
        {state.finished ? (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 tabular-nums"
          >
            <span className="text-primary font-semibold">
              <Trans>清台完成！</Trans>
            </span>
            <span className="text-muted-foreground">
              <Plural
                value={{
                  shotCount: state.shotCount,
                }}
                one="共 # 杆"
                other="共 # 杆"
              />
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 tabular-nums">
            <span className="font-medium">
              <Plural
                value={{
                  shotNumber: state.shotCount + 1,
                }}
                one="第 # 杆"
                other="第 # 杆"
              />
            </span>
            <span className="text-muted-foreground">
              <Plural
                value={{
                  remainingBallCount: remaining,
                }}
                one="剩余 # 球"
                other="剩余 # 球"
              />
            </span>
            {desktop ? (
              <BallTray
                state={state}
                ids={state.balls
                  .filter((ball) => ball.id)
                  .map((ball) => ball.id)}
              />
            ) : null}
          </div>
        )}
      </div>
    </GameDisplayBar>
  );
}
