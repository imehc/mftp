import { Trans, useLingui } from "@lingui/react/macro";
import { Bot, Target, Users } from "lucide-react";

import type { Difficulty } from "../../engine/ai";
import { useGameSetup } from "../../engine/storage/setup-preferences";
import {
  GameModeSelect,
  GameSelect,
  GameSetupLayout,
} from "../../engine/ui/GameSetupLayout";
import {
  BILLIARDS_GAME_ID,
  type BilliardsDiscipline,
  type BilliardsMode,
  type RedCount,
} from "../types";

export function BilliardsModeMenu({
  discipline,
  onDisciplineChange,
  onBeforeStart,
  onStart,
}: {
  discipline: BilliardsDiscipline;
  onDisciplineChange(discipline: BilliardsDiscipline): void;
  onBeforeStart?(): Promise<void>;
  onStart(mode: BilliardsMode): void;
}) {
  const { t } = useLingui();
  const [preference, update] = useGameSetup(BILLIARDS_GAME_ID);
  const mode =
    preference.mode === "hotseat" || preference.mode === "practice"
      ? preference.mode
      : "ai";
  const reds = preference.reds ?? 15;
  const difficulty = preference.difficulty ?? "medium";
  const playerBreaks = preference.playerBreaks ?? true;
  const config =
    discipline === "snooker" ? ({ discipline, reds } as const) : { discipline };

  return (
    <GameSetupLayout
      gameId={BILLIARDS_GAME_ID}
      onBeforeStart={onBeforeStart}
      mode={
        <GameModeSelect
          label={<Trans>对局模式</Trans>}
          value={mode}
          onChange={(value) =>
            update({ mode: value as "ai" | "hotseat" | "practice" })
          }
          options={[
            {
              value: "ai",
              label: t({ message: "电脑对战" }),
              icon: <Bot aria-hidden className="size-3.5 shrink-0" />,
            },
            {
              value: "hotseat",
              label: t({ message: "双人对战" }),
              icon: <Users aria-hidden className="size-3.5 shrink-0" />,
            },
            {
              value: "practice",
              label: t({ message: "练习模式" }),
              icon: <Target aria-hidden className="size-3.5 shrink-0" />,
            },
          ]}
        />
      }
      actionLabel={mode === "practice" ? <Trans>开始练习</Trans> : undefined}
      onStart={() =>
        onStart(
          mode === "ai"
            ? { kind: mode, difficulty, playerBreaks, ...config }
            : { kind: mode, ...config },
        )
      }
    >
      <GameSelect
        label={<Trans comment="台球开局规则选择">玩法</Trans>}
        value={discipline}
        onChange={(value) => onDisciplineChange(value as BilliardsDiscipline)}
        options={[
          { value: "eight-ball", label: t({ message: "中式八球" }) },
          { value: "nine-ball", label: t({ message: "美式九球" }) },
          { value: "snooker", label: t({ message: "斯诺克" }) },
        ]}
      />
      {discipline === "snooker" ? (
        <GameSelect
          label={<Trans>红球数</Trans>}
          value={String(reds)}
          onChange={(value) => update({ reds: Number(value) as RedCount })}
          options={[
            { value: "6", label: t({ message: "六红球" }) },
            { value: "10", label: t({ message: "十红球" }) },
            { value: "15", label: t({ message: "十五红球" }) },
          ]}
        />
      ) : null}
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
            value={playerBreaks ? "me" : "ai"}
            onChange={(value) => update({ playerBreaks: value === "me" })}
            options={[
              { value: "me", label: t({ message: "我先开球" }) },
              { value: "ai", label: t({ message: "电脑先开球" }) },
            ]}
          />
        </>
      ) : null}
    </GameSetupLayout>
  );
}
