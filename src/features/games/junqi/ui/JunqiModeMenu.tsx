import { Trans, useLingui } from "@lingui/react/macro";

import { BoardModeMenu, GameSelect } from "../../engine/ui/BoardModeMenu";
import { VARIANT_LABELS } from "../labels";
import { JUNQI_GAME_ID, type JunqiMode, type JunqiVariant } from "../types";

export function JunqiModeMenu({
  floating = false,
  onStart,
  variant,
  onVariant,
}: {
  floating?: boolean;
  onStart(mode: JunqiMode): void;
  variant: JunqiVariant;
  onVariant(variant: JunqiVariant): void;
}) {
  const { t } = useLingui();
  return (
    <BoardModeMenu
      gameId={JUNQI_GAME_ID}
      red
      allowHotseat={false}
      floating={floating}
      seatColors={variant === "flip" ? null : ["red", "black"]}
      setup={
        <GameSelect
          label={<Trans comment="军棋开局选择明棋、暗棋或翻棋">玩法</Trans>}
          value={variant}
          onChange={(value) => onVariant(value as JunqiVariant)}
          options={Object.entries(VARIANT_LABELS).map(([value, label]) => ({
            value,
            label: t(label),
          }))}
        />
      }
      seatLabels={
        variant === "flip"
          ? [
              t({ message: "先翻", comment: "翻棋开局由本地玩家首先翻子" }),
              t({ message: "后翻", comment: "翻棋开局由电脑首先翻子" }),
            ]
          : undefined
      }
      onStart={(mode) => {
        if (mode.kind === "online") onStart({ kind: "online", variant });
        if (mode.kind === "ai")
          onStart({
            ...mode,
            variant,
            localSeat: mode.localSeat === 1 ? 1 : 0,
          });
      }}
    />
  );
}
