import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  ArrowLeft,
  CheckCircle2,
  Flag,
  Play,
  RefreshCw,
  Scale,
  Trophy,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { useGamesHistoryStore } from "../storage/history";
import { VictoryConfetti } from "./VictoryConfetti";

export type GameResultTone = "win" | "loss" | "draw" | "neutral";

/** 终局结果条：语义结果徽记 + 一键回放直达 + 再来一局 / 返回出口。 */
export function GameResultBar({
  title,
  details,
  tone,
  rematchWaiting = false,
  celebrate = false,
  replayRecordId,
  replayFrom,
  rematchLabel,
  exitLabel,
  onRematch,
  onExit,
}: {
  title: ReactNode;
  details?: ReactNode;
  tone?: GameResultTone;
  rematchWaiting?: boolean;
  celebrate?: boolean;
  replayRecordId?: string;
  replayFrom?: string;
  rematchLabel?: ReactNode;
  exitLabel?: ReactNode;
  onRematch: () => void;
  onExit?: () => void;
}) {
  const desktop = useDesktopLayout();
  const replayReady = useGamesHistoryStore((state) =>
    replayRecordId
      ? state.records.some(
          (record) => record.id === replayRecordId && record.replay === "ready",
        )
      : false,
  );
  const resolvedTone: GameResultTone = tone ?? (celebrate ? "win" : "neutral");
  const Icon =
    resolvedTone === "win"
      ? Trophy
      : resolvedTone === "draw"
        ? Scale
        : resolvedTone === "loss"
          ? Flag
          : CheckCircle2;

  return (
    <>
      {celebrate ? <VictoryConfetti /> : null}
      <section
        aria-live="polite"
        className="border-border/80 bg-surface/95 motion-safe:animate-in motion-safe:slide-in-from-bottom-2 pointer-events-auto relative z-30 shrink-0 border-t px-3 pt-2.5 pb-[max(0.625rem,var(--safe-bottom,0px))] backdrop-blur-md motion-safe:duration-200 md:px-4"
      >
        <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-2.5 md:flex-row md:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg",
                resolvedTone === "win"
                  ? "bg-success/15 text-success"
                  : resolvedTone === "neutral"
                    ? "bg-accent-soft text-primary"
                    : "bg-muted text-muted-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 text-left">
              <div className="text-sm font-semibold">{title}</div>
              {details ? (
                <div className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                  {details}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex w-full shrink-0 flex-wrap gap-2 md:w-auto">
            {replayReady && replayRecordId ? (
              <Button
                size="sm"
                variant="outline"
                className="flex-1 md:flex-initial"
                asChild
              >
                <Link
                  to="/games/replay/$recordId"
                  params={{ recordId: replayRecordId }}
                  search={{ from: replayFrom ?? "/games/history" }}
                >
                  {desktop ? <Play data-icon="inline-start" /> : null}
                  <Trans comment="终局结果条一键查看本局回放">查看回放</Trans>
                </Link>
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="soft"
              className="flex-1 md:min-w-28 md:flex-initial"
              disabled={rematchWaiting}
              onClick={onRematch}
            >
              {desktop ? <RefreshCw data-icon="inline-start" /> : null}
              {rematchWaiting ? (
                <Trans>等待对方…</Trans>
              ) : (
                (rematchLabel ?? <Trans>再来一局</Trans>)
              )}
            </Button>
            {onExit ? (
              <Button
                size="sm"
                variant="outline"
                className="flex-1 md:min-w-28 md:flex-initial"
                onClick={onExit}
              >
                {desktop ? <ArrowLeft data-icon="inline-start" /> : null}
                {exitLabel ?? <Trans>退出</Trans>}
              </Button>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}
