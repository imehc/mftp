import { Plural, Trans } from "@lingui/react/macro";

import { GameAnimatedNumber } from "../../engine/ui/GameAnimatedNumber";
import { GameMatchDisplay } from "../../engine/ui/GameMatchDisplay";
import { GamePlayerLabel } from "../../engine/ui/GamePlayerLabel";
import { GameThinkingIndicator } from "../../engine/ui/GameThinkingIndicator";
import type { BilliardsMatchContext } from "../billiards-match-view-types";
import { BilliardsGroupLabel } from "./BilliardsGroupLabel";
import { BilliardsTargets } from "./BilliardsTargets";

/** 台球对局与棋类共享双方靠边、杆数居中的一行状态。 */
export function BilliardsMatchScore({
  match,
  aiThinking,
}: {
  match: BilliardsMatchContext;
  aiThinking: boolean;
}) {
  const { mode, state, snapshot } = match;
  const active =
    snapshot.activeSeat === 0
      ? "local"
      : snapshot.activeSeat === 1
        ? "opponent"
        : undefined;

  const statistic = (seat: number) => {
    if (state.variant === "snooker")
      return (
        <GameAnimatedNumber
          value={state.scores[seat]}
          sequence={state.shotCount}
          motion="roll"
        />
      );
    if (state.variant === "nine-ball") {
      const foulCount = state.consecutiveFouls[seat];
      return (
        <span>
          <span className="billiards-stat-full">
            <Trans comment="九球连续犯规计数，三次连续犯规判负。">
              犯规 {foulCount}/3
            </Trans>
          </span>
          <span className="billiards-stat-short" aria-hidden="true">
            <Trans
              context="窄屏九球犯规"
              comment="九球状态栏的紧凑连续犯规计数；英文 F 表示 Fouls，完整语义由隐藏文字提供"
            >
              犯规 {foulCount}/3
            </Trans>
          </span>
        </span>
      );
    }
    if (state.variant === "eight-ball" && !state.openTable && !state.finished)
      return <BilliardsGroupLabel state={state} seat={seat} />;
    return null;
  };

  const localStats = statistic(0),
    opponentStats = statistic(1);
  return (
    <GameMatchDisplay
      className={
        state.variant === "nine-ball" && !state.finished
          ? "billiards-nine-display"
          : undefined
      }
      details={
        state.variant === "nine-ball" && !state.finished ? (
          <BilliardsTargets state={state} />
        ) : undefined
      }
      players={{
        local: (
          <>
            <GamePlayerLabel
              identity={mode.kind === "ai" ? "you" : "player1"}
            />
            {localStats !== null ? (
              <>
                <span className="billiards-stat-separator"> · </span>
                {localStats}
              </>
            ) : null}
          </>
        ),
        opponent: (
          <>
            {opponentStats !== null ? (
              <>
                {opponentStats}
                <span className="billiards-stat-separator"> · </span>
              </>
            ) : null}
            <GamePlayerLabel
              identity={mode.kind === "ai" ? "computer" : "player2"}
            />
          </>
        ),
        active: state.finished ? undefined : active,
        activitySide: active,
        activity: aiThinking ? <GameThinkingIndicator /> : null,
      }}
      metrics={
        <span>
          {state.finished ? (
            <Plural
              value={{ shotCount: state.shotCount }}
              one="共 # 杆"
              other="共 # 杆"
            />
          ) : (
            <Plural
              value={{ shotNumber: state.shotCount + 1 }}
              one="第 # 杆"
              other="第 # 杆"
            />
          )}
          {state.variant === "eight-ball" &&
          state.openTable &&
          !state.finished ? (
            <>
              {" "}
              · <Trans>未分组</Trans>
            </>
          ) : null}
        </span>
      }
    />
  );
}
