import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { Play } from "lucide-react";
import { type ReactNode, useId } from "react";

import AppPageContent from "~/components/AppPageContent";
import FixedSelect from "~/components/FixedSelect";
import { Button } from "~/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

import { GameHistoryPanel } from "./GameHistory";
import { GameSetupSelect } from "./GameSetupSelect";
import { useGamesHistoryStore } from "./history";

interface GameSelectProps {
  label: ReactNode;
  value: string;
  onChange(value: string): void;
  options: { value: string; label: ReactNode }[];
}

export function GameSelect(props: GameSelectProps) {
  return <GameSetupSelect {...props} density="adaptive" />;
}

export function GameModeSelect({
  label,
  value,
  onChange,
  options,
}: GameSelectProps) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id} className="sr-only">
        {label}
      </FieldLabel>
      <FixedSelect value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full" wrapValue>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </FixedSelect>
    </Field>
  );
}

/** 开局选择只调整偏好，单个开始动作才进入会话或联机大厅。 */
export function GameSetupLayout({
  gameId,
  mode,
  children,
  onStart,
  actionLabel,
}: {
  gameId: string;
  mode: ReactNode;
  children: ReactNode;
  onStart(): void;
  actionLabel?: ReactNode;
}) {
  const hasHistory = useGamesHistoryStore((state) =>
    state.records.some((record) => record.gameId === gameId),
  );
  return (
    <AppPageContent
      bottomInset="scroll"
      className={hasHistory ? undefined : "justify-center"}
    >
      <section
        className={cn(
          "min-w-0",
          hasHistory
            ? "flex flex-wrap items-center gap-x-6 gap-y-3"
            : "bg-card mx-auto flex w-full max-w-lg flex-col gap-5 rounded-xl border p-4",
        )}
      >
        <div className={cn("w-full min-w-0", hasHistory && "sm:w-72")}>
          {mode}
        </div>
        <FieldGroup
          density="compact"
          className={cn(
            "min-w-0 has-[>div:empty]:hidden",
            hasHistory ? "w-auto flex-[1_1_24rem]" : "w-full",
          )}
        >
          <div
            className={cn(
              "min-w-0 gap-x-6 gap-y-3",
              hasHistory
                ? "flex flex-wrap items-center"
                : "grid grid-cols-1 sm:grid-cols-2",
            )}
          >
            {children}
          </div>
        </FieldGroup>
        <Button
          fullWidth
          className={hasHistory ? "sm:w-fit" : undefined}
          onClick={onStart}
        >
          <Play />
          {actionLabel ?? <Trans>开始对局</Trans>}
        </Button>
      </section>
      <GameHistoryPanel gameId={gameId} className="border-t pt-4" />
    </AppPageContent>
  );
}
