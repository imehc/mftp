import { Trans, useLingui } from "@lingui/react/macro";
import { Bot, Radar, Users } from "lucide-react";
import type { ReactNode } from "react";

import type { Difficulty } from "../ai";
import { useGameSetup } from "../storage/setup-preferences";
import type { SeatIndex } from "../types";
import { GameColorDot, type GamePlayerColor } from "./GamePlayerLabel";
import {
  type GameChoiceOption,
  GameModeSelect,
  GameSelect,
  GameSetupLayout,
} from "./GameSetupLayout";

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
  floating = false,
  seatLabels,
  seatColors,
}: {
  gameId: string;
  red?: boolean;
  options?: ReactNode;
  onStart(mode: BoardMode): void;
  allowOnline?: boolean;
  allowHotseat?: boolean;
  setup?: ReactNode;
  floating?: boolean;
  seatLabels?: [ReactNode, ReactNode];
  seatColors?: [GamePlayerColor, GamePlayerColor] | null;
}) {
  const { t } = useLingui();
  const [preference, update] = useGameSetup(gameId);
  const modes: GameChoiceOption[] = [
    {
      value: "ai",
      label: t({ message: "电脑对战" }),
      icon: <Bot aria-hidden className="size-3.5 shrink-0" />,
    },
    ...(allowHotseat
      ? [
          {
            value: "hotseat",
            label: t({ message: "双人对战" }),
            icon: <Users aria-hidden className="size-3.5 shrink-0" />,
          },
        ]
      : []),
    ...(allowOnline
      ? [
          {
            value: "online",
            label: t({ message: "局域网联机" }),
            icon: <Radar aria-hidden className="size-3.5 shrink-0" />,
          },
        ]
      : []),
  ];
  const mode = modes.some((item) => item.value === preference.mode)
    ? (preference.mode as "ai" | "hotseat" | "online")
    : "ai";
  const difficulty = preference.difficulty ?? "medium";
  const localSeat: SeatIndex = preference.localSeat === 1 ? 1 : 0;
  const resolvedSeatColors: [GamePlayerColor, GamePlayerColor] | null =
    seatColors === undefined
      ? red
        ? ["red", "black"]
        : ["black", "white"]
      : seatColors;

  return (
    <GameSetupLayout
      gameId={gameId}
      floating={floating}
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
      actionIcon={
        mode === "online" ? <Radar data-icon="inline-start" /> : undefined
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
                icon: resolvedSeatColors ? (
                  <GameColorDot color={resolvedSeatColors[0]} />
                ) : undefined,
                label:
                  seatLabels?.[0] ??
                  (red
                    ? t({ message: "先手（执红）" })
                    : t({ message: "先手（执黑）" })),
              },
              {
                value: "1",
                icon: resolvedSeatColors ? (
                  <GameColorDot color={resolvedSeatColors[1]} />
                ) : undefined,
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
