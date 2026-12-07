import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { Difficulty } from "./ai";
import { GameModeSelect, GameSelect, GameSetupLayout } from "./GameSetupLayout";
import { useGameSetup } from "./setup-preferences";
import type { SeatIndex } from "./types";

export { GameSelect } from "./GameSetupLayout";

export type BoardMode =
  | { kind: "ai"; difficulty: Difficulty; localSeat: SeatIndex }
  | { kind: "hotseat" | "online" };

export function BoardModeMenu({
  gameId,
  red = false,
  options,
  onStart,
  allowOnline = true,
  allowHotseat = true,
  setup,
  seatLabels,
}: {
  gameId: string;
  red?: boolean;
  options?: ReactNode;
  onStart(mode: BoardMode): void;
  allowOnline?: boolean;
  allowHotseat?: boolean;
  setup?: ReactNode;
  seatLabels?: [ReactNode, ReactNode];
}) {
  const { t } = useLingui();
  const [preference, update] = useGameSetup(gameId);
  const modes = [
    { value: "ai", label: t({ message: "电脑对战" }) },
    ...(allowHotseat
      ? [{ value: "hotseat", label: t({ message: "双人对战" }) }]
      : []),
    ...(allowOnline
      ? [{ value: "online", label: t({ message: "局域网联机" }) }]
      : []),
  ];
  const mode = modes.some((item) => item.value === preference.mode)
    ? (preference.mode as "ai" | "hotseat" | "online")
    : "ai";
  const difficulty = preference.difficulty ?? "medium";
  const localSeat = preference.localSeat ?? 0;
  return (
    <GameSetupLayout
      gameId={gameId}
      mode={
        <GameModeSelect
          label={<Trans>对局模式</Trans>}
          value={mode}
          onChange={(value) =>
            update({ mode: value as "ai" | "hotseat" | "online" })
          }
          options={modes}
        />
      }
      actionLabel={
        mode === "online" ? <Trans>创建或加入房间</Trans> : undefined
      }
      onStart={() =>
        onStart(
          mode === "ai"
            ? { kind: mode, difficulty, localSeat }
            : { kind: mode },
        )
      }
    >
      {setup}
      {options}
      {mode === "ai" ? (
        <>
          <GameSelect
            label={<Trans>难度</Trans>}
            value={difficulty}
            onChange={(value) => update({ difficulty: value as Difficulty })}
            options={[
              { value: "easy", label: t({ message: "简单" }) },
              { value: "medium", label: t({ message: "中等" }) },
              { value: "hard", label: t({ message: "困难" }) },
            ]}
          />
          <GameSelect
            label={<Trans>先后手</Trans>}
            value={String(localSeat)}
            onChange={(value) => update({ localSeat: Number(value) as 0 | 1 })}
            options={[
              {
                value: "0",
                label:
                  seatLabels?.[0] ??
                  (red
                    ? t({ message: "先手（执红）" })
                    : t({ message: "先手（执黑）" })),
              },
              {
                value: "1",
                label:
                  seatLabels?.[1] ??
                  (red
                    ? t({ message: "后手（执黑）" })
                    : t({ message: "后手（执白）" })),
              },
            ]}
          />
        </>
      ) : null}
    </GameSetupLayout>
  );
}
