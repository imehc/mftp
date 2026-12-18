import { Plural, Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { History, Play } from "lucide-react";
import { m } from "motion/react";
import { Children, type ReactNode, useId, useState } from "react";

import AppPageContent from "~/components/AppPageContent";
import { AnimatedHeight } from "~/components/motion";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { SurfacePanel } from "~/components/workbench";
import { INDICATOR_SPRING, prefersReducedMotion } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { computeGameStats } from "../../hub/game-stats";
import { gameMetadata } from "../game-catalog";
import { useGameHistory } from "../storage/history";
import {
  GameHistoryClearButton,
  GameHistoryLink,
  GameHistoryList,
  GameHistoryPanel,
} from "./GameHistory";

export interface GameChoiceOption {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
}

interface GameSelectProps {
  label: ReactNode;
  value: string;
  onChange(value: string): void;
  options: readonly GameChoiceOption[];
}

/** 紧凑开局参数组：标签与分段直选紧贴排布，最小化纵向占位。 */
export function GameSelect({
  label,
  value,
  onChange,
  options,
}: GameSelectProps) {
  const labelId = useId();
  const indicatorId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span
        id={labelId}
        className="text-muted-foreground px-0.5 text-[11px] font-medium"
      >
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className={cn(
          "border-border/75 bg-muted/50 grid min-w-0 gap-0.5 rounded-lg border p-0.5",
          options.length === 2 ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                if (!active) onChange(option.value);
              }}
              className={cn(
                "focus-visible:ring-ring relative isolate flex min-h-10 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-xs transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-8",
                active
                  ? "text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active ? (
                <m.span
                  layoutId={indicatorId}
                  transition={INDICATOR_SPRING}
                  aria-hidden
                  className="bg-background ring-border/70 pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-2xs ring-1"
                />
              ) : null}
              {option.icon}
              <span className="truncate">{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 顶层对局模式分段切换器：一步直选，无传统下拉表单。 */
export function GameModeSelect({
  label,
  value,
  onChange,
  options,
}: GameSelectProps) {
  const labelId = useId();
  const indicatorId = useId();
  return (
    <div className="flex min-w-0 flex-col">
      <span id={labelId} className="sr-only">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className={cn(
          "border-border/75 bg-muted/55 grid min-w-0 gap-0.5 rounded-lg border p-0.5",
          options.length === 2 ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                if (!active) onChange(option.value);
              }}
              className={cn(
                "focus-visible:ring-ring relative isolate flex min-h-10 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-8",
                active
                  ? "text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active ? (
                <m.span
                  layoutId={indicatorId}
                  transition={INDICATOR_SPRING}
                  aria-hidden
                  className="bg-background ring-border/70 pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-2xs ring-1"
                />
              ) : null}
              {option.icon ? (
                <span className="max-[360px]:hidden">{option.icon}</span>
              ) : null}
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 开局配置布局：
 * - `floating = true`（桌面端棋类）：作为毛玻璃浮窗直接叠在同一个持久化棋盘舞台上，
 *   点击开始浮窗平滑退场，底层棋盘原地无缝切换至可交互态，零卸载、零闪烁、零位移。
 * - 桌面端无底层舞台（台球）：居中呈现同款紧凑浮窗卡片。
 * - 移动端：受限于屏幕空间，采用简洁紧凑的独立中间配置页。
 */
export function GameSetupLayout({
  gameId,
  mode,
  floating = false,
  children,
  onBeforeStart,
  onStart,
  actionLabel,
  actionIcon,
}: {
  gameId: string;
  mode: ReactNode;
  /** 作为浮层叠放在共享的真实游戏舞台上方（桌面端棋类使用）。 */
  floating?: boolean;
  children?: ReactNode;
  /** 开始前的异步准备（例如等待台球预热物理引擎），与浮窗退场动画并行完成。 */
  onBeforeStart?(): Promise<void>;
  onStart(): void;
  actionLabel?: ReactNode;
  actionIcon?: ReactNode;
}) {
  const desktop = useDesktopLayout();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const records = useGameHistory(gameId);
  const hasHistory = records.length > 0;
  const meta = gameMetadata(gameId);
  const stats = hasHistory ? computeGameStats(records) : null;
  const totalMatches = stats?.total ?? 0;
  const winRate = stats?.winRate ?? null;

  const handleStart = async () => {
    if (starting) return;
    const reducedMotion = prefersReducedMotion();
    const shouldAnimate = (floating || desktop) && !reducedMotion;

    if (!shouldAnimate && !onBeforeStart) {
      onStart();
      return;
    }

    setStarting(true);
    try {
      const tasks: Promise<unknown>[] = [];
      if (shouldAnimate) {
        tasks.push(
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 180);
          }),
        );
      }
      if (onBeforeStart) tasks.push(onBeforeStart());
      await Promise.all(tasks);
      onStart();
    } finally {
      setStarting(false);
    }
  };

  const optionCount = Children.toArray(children).filter(Boolean).length;
  const controls = (
    <>
      {mode}
      <AnimatedHeight
        transitionKey={optionCount}
        className={optionCount === 0 ? "-my-1.75" : undefined}
        innerClassName="flex flex-col gap-2.5 empty:hidden"
      >
        {children}
      </AnimatedHeight>
      <Button
        variant="soft"
        fullWidth
        className="md:h-9"
        disabled={starting}
        onClick={() => void handleStart()}
      >
        {actionIcon ?? <Play data-icon="inline-start" />}
        {actionLabel ?? <Trans>开始对局</Trans>}
      </Button>
    </>
  );

  const historySheet = (
    <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 p-0 md:max-w-md"
      >
        <SheetHeader showCloseButton className="border-border/80 border-b">
          <SheetTitle>
            {meta ? (
              <>
                {meta.title} · <Trans>最近对局</Trans>
              </>
            ) : (
              <Trans>最近对局</Trans>
            )}
          </SheetTitle>
          {stats ? (
            <SheetDescription className="tabular-nums">
              {winRate !== null ? (
                <Trans>
                  {totalMatches} 局 · 胜率 {winRate}%
                </Trans>
              ) : (
                <Plural value={totalMatches} other="# 局" />
              )}
            </SheetDescription>
          ) : null}
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <div className="flex items-center justify-between gap-2">
            <GameHistoryLink gameId={gameId} />
            <GameHistoryClearButton gameId={gameId} />
          </div>
          <SurfacePanel variant="inset" className="px-2 py-1">
            <GameHistoryList
              records={records.slice(0, 12)}
              replayFrom={`/games/${gameId}`}
            />
          </SurfacePanel>
        </div>
      </SheetContent>
    </Sheet>
  );

  const popoverCard = (
    <section
      data-slot="game-setup-popover"
      className={cn(
        "border-border/80 bg-popover/92 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 pointer-events-auto flex max-h-full w-full max-w-sm flex-col gap-3.5 overflow-y-auto rounded-2xl border p-4 shadow-2xl ring-1 ring-black/6 backdrop-blur-xl transition-[opacity,transform] duration-200 ease-out motion-safe:duration-150 motion-reduce:transition-none dark:ring-white/10",
        starting && "pointer-events-none translate-y-2 scale-95 opacity-0",
      )}
    >
      {controls}

      {hasHistory ? (
        <div className="border-border/70 flex items-center justify-between gap-2 border-t pt-2.5 text-xs">
          <span className="text-muted-foreground truncate tabular-nums">
            {winRate !== null ? (
              <Trans>
                {totalMatches} 局 · 胜率 {winRate}%
              </Trans>
            ) : (
              <Plural value={totalMatches} other="# 局" />
            )}
          </span>
          <Button
            variant="ghost"
            size="xs"
            className="text-primary hover:text-primary shrink-0"
            onClick={() => setHistoryOpen(true)}
          >
            <History data-icon="inline-start" />
            <Trans>最近对局</Trans>
          </Button>
        </div>
      ) : null}
    </section>
  );

  if (floating) {
    return (
      <>
        <div
          className={cn(
            "bg-background/15 pointer-events-none absolute inset-0 z-30 transition-opacity duration-200 motion-reduce:transition-none",
            starting ? "opacity-0" : "opacity-100",
          )}
        />
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4">
          {popoverCard}
        </div>
        {historySheet}
      </>
    );
  }

  if (desktop) {
    return (
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
        {popoverCard}
        {historySheet}
      </div>
    );
  }

  /* 移动端中间配置页：垂直居中、紧凑排布，内容较长时仍可自然滚动不裁切 */
  return (
    <AppPageContent bottomInset="scroll">
      <div className="mx-auto my-auto flex w-full max-w-md min-w-0 flex-col gap-3.5 py-2">
        <SurfacePanel variant="inset" className="flex flex-col gap-3 p-3.5">
          {controls}
        </SurfacePanel>
        {hasHistory ? <GameHistoryPanel gameId={gameId} limit={4} /> : null}
      </div>
    </AppPageContent>
  );
}
