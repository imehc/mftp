import { Plural, Trans } from "@lingui/react/macro";

import { GameAnimatedNumber } from "../../engine/ui/GameAnimatedNumber";
import { ballGroup, type EightBallState } from "../types";

/** 第一行以紧凑文字绑定组别与数量，第二行只保留球列。 */
export function BilliardsGroupLabel({
  state,
  seat,
}: {
  state: EightBallState;
  seat: number;
}) {
  const group = state.groups[seat];
  if (!group || state.openTable) return null;
  const remaining = state.balls.filter(
    (ball) => ballGroup(ball.id) === group && !ball.potted,
  ).length;
  return (
    <span>
      <span aria-hidden="true">
        <span className="billiards-group-name">
          {group === "solids" ? (
            <Trans comment="八球分组名称，后接剩余球数">全色</Trans>
          ) : (
            <Trans comment="八球分组名称，后接剩余球数">花色</Trans>
          )}
        </span>
        <span className="billiards-group-short">
          {group === "solids" ? (
            <Trans
              context="窄屏八球分组"
              comment="窄屏组别缩写，英文用 Sol，后接剩余球数"
            >
              全色
            </Trans>
          ) : (
            <Trans
              context="窄屏八球分组"
              comment="窄屏组别缩写，英文用 Str，后接剩余球数"
            >
              花色
            </Trans>
          )}
        </span>{" "}
        <GameAnimatedNumber value={remaining} sequence={state.shotCount} />
      </span>
      <span className="sr-only">
        {group === "solids" ? <Trans>全色球</Trans> : <Trans>花色球</Trans>} ·{" "}
        <Plural value={remaining} one="剩余 # 球" other="剩余 # 球" />
      </span>
    </span>
  );
}
