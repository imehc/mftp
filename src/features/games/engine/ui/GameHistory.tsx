import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowUpRight, ChevronRight, History, Play } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import {
  HairlineList,
  InlineErrorBanner,
  PropertyRow,
  SurfacePanel,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { summarizeHistory } from "../../history/history-summary";
import { ReplayHistoryAction } from "../../replay/ui/ReplayHistoryAction";
import { gameMetadata } from "../game-catalog";
import {
  clearGameHistoryWithReplays,
  type GameHistoryRecord,
  useGameHistory,
} from "../storage/history";

/** 历史列表与详情抽屉共用同一摘要投影，固定尾部动作列保证有无回放均严格右对齐。 */
export function GameHistoryList<P = unknown>({
  records,
  showGameIcon = false,
  replayFrom = "/games/history",
  compact = false,
}: {
  records: GameHistoryRecord<P>[];
  showGameIcon?: boolean;
  replayFrom?: string;
  compact?: boolean;
}) {
  const { t, i18n } = useLingui();
  const desktop = useDesktopLayout();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = records.find((record) => record.id === selectedId);
  const formatter = new Intl.DateTimeFormat(i18n.locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const fullDate = new Intl.DateTimeFormat(i18n.locale, {
    dateStyle: "long",
    timeStyle: "short",
  });
  const detail = selected ? summarizeHistory(selected) : null;
  const selectedMeta = selected ? gameMetadata(selected.gameId) : undefined;
  const SelectedIcon = selectedMeta?.icon;

  return (
    <>
      <ul className="divide-border/70 flex min-w-0 flex-col divide-y">
        {records.map((record) => {
          const item = summarizeHistory(record);
          const meta = showGameIcon ? gameMetadata(record.gameId) : undefined;
          const Icon = meta?.icon;
          const canReplay = record.replay === "ready";
          return (
            <li
              key={record.id}
              className="group/row flex min-w-0 items-center gap-1 py-0.5"
            >
              <button
                type="button"
                onClick={() => setSelectedId(record.id)}
                className={cn(
                  "focus-visible:ring-ring [@media(hover:hover)]:hover:bg-accent/60 relative flex min-h-[max(44px,2.75rem)] min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2 motion-safe:transition-colors motion-safe:duration-150",
                  compact ? "px-1.5 py-2" : "px-2 py-2.5",
                )}
              >
                {Icon ? (
                  <span className="bg-muted/65 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md">
                    <Icon aria-hidden className="size-3.5" />
                  </span>
                ) : null}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 items-baseline justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
                          item.tone === "success"
                            ? "bg-success/12 text-success"
                            : "bg-muted/70 text-foreground/85",
                        )}
                      >
                        {item.result}
                      </span>
                      {item.title ? (
                        <span className="truncate font-medium">
                          {item.title}
                        </span>
                      ) : null}
                    </span>
                    {item.metric ? (
                      <span className="text-foreground/85 shrink-0 text-right text-xs font-medium tabular-nums">
                        {item.metric}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground flex items-baseline justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate">{item.details}</span>
                    <time
                      className="shrink-0 text-right tabular-nums"
                      dateTime={new Date(record.finishedAt).toISOString()}
                      title={fullDate.format(record.finishedAt)}
                    >
                      {formatter.format(record.finishedAt)}
                    </time>
                  </span>
                </span>
                <span className="sr-only">
                  <Trans comment="打开已完成游戏的结果摘要">查看对局详情</Trans>
                </span>
              </button>

              {/* 固定宽度尾部动作列：有回放为快捷回放按钮，无回放为等宽箭头提示，全列表严格右对齐 */}
              <div className="flex w-10 shrink-0 items-center justify-center md:w-8">
                {canReplay ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-primary"
                    asChild
                  >
                    <Link
                      to="/games/replay/$recordId"
                      params={{ recordId: record.id }}
                      search={{ from: replayFrom }}
                      aria-label={t({
                        message: "查看回放",
                        comment: "历史列表行内一键打开该对局回放的按钮",
                      })}
                      title={t`查看回放`}
                    >
                      <Play />
                    </Link>
                  </Button>
                ) : (
                  <ChevronRight
                    aria-hidden
                    className="text-muted-foreground/45 size-4"
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <SheetContent
          side={desktop ? "right" : "bottom"}
          showCloseButton={false}
          className={cn(
            "gap-0 p-0",
            desktop ? "w-full md:max-w-md" : "max-h-[85dvh] rounded-t-2xl",
          )}
        >
          <SheetHeader showCloseButton className="border-border/80 border-b">
            <SheetTitle className="flex items-center gap-2">
              {SelectedIcon ? (
                <span className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-md">
                  <SelectedIcon aria-hidden className="size-3.5" />
                </span>
              ) : null}
              <Trans>对局详情</Trans>
            </SheetTitle>
            {selected ? (
              <SheetDescription className="tabular-nums">
                {fullDate.format(selected.finishedAt)}
              </SheetDescription>
            ) : null}
          </SheetHeader>
          {selected && detail ? (
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <SurfacePanel variant="subtle" className="p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold",
                      detail.tone === "success"
                        ? "bg-success/15 text-success"
                        : "bg-background text-foreground",
                    )}
                  >
                    {detail.result}
                  </span>
                  {detail.title ? (
                    <span className="text-sm font-semibold">
                      {detail.title}
                    </span>
                  ) : null}
                </div>
                <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                  {detail.details}
                </p>
              </SurfacePanel>

              {detail.facts?.length ? (
                <SurfacePanel variant="inset" className="px-3.5 py-0.5">
                  <HairlineList>
                    {detail.facts.map((fact, index) => (
                      <PropertyRow
                        key={index}
                        label={
                          <span className="text-muted-foreground text-xs font-normal">
                            {fact.label}
                          </span>
                        }
                        className="min-h-9 py-2"
                      >
                        <span className="text-right text-sm font-medium break-words tabular-nums">
                          {fact.value}
                        </span>
                      </PropertyRow>
                    ))}
                  </HairlineList>
                </SurfacePanel>
              ) : detail.metric ? (
                <p className="text-sm font-medium tabular-nums">
                  {detail.metric}
                </p>
              ) : null}

              <div className="pt-1">
                <ReplayHistoryAction record={selected} />
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

export function GameHistoryClearButton({ gameId }: { gameId?: string }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trans comment="清空当前游戏筛选范围内的历史">清空记录</Trans>
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {gameId ? (
                <Trans>清空此游戏的历史记录？</Trans>
              ) : (
                <Trans>清空全部游戏的历史记录？</Trans>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {gameId ? (
                <Trans>此游戏在本机的历史记录将被清空，无法恢复。</Trans>
              ) : (
                <Trans>所有小游戏在本机的已完成记录将被清空，无法恢复。</Trans>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                setBusy(true);
                setError(null);
                void clearGameHistoryWithReplays(gameId)
                  .then(() => setOpen(false))
                  .catch(setError)
                  .finally(() => setBusy(false));
              }}
            >
              <Trans comment="确认删除当前范围的游戏历史">确认清空</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function GameHistoryLink({
  gameId,
  children,
}: {
  gameId?: string;
  children?: ReactNode;
}) {
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/games/history" search={{ game: gameId }}>
        {children ?? <Trans>查看全部</Trans>}
        <ArrowUpRight data-icon="inline-end" />
      </Link>
    </Button>
  );
}

export function GameHistoryPanel<P = unknown>({
  gameId,
  className,
  limit = 5,
}: {
  gameId: string;
  className?: string;
  limit?: number;
}) {
  const records = useGameHistory<P>(gameId);
  if (!records.length) return null;
  return (
    <SurfacePanel
      variant="inset"
      title={
        <span className="inline-flex items-center gap-1.5">
          <History className="size-3.5" aria-hidden />
          <Trans>最近对局</Trans>
          <span className="text-muted-foreground/75 tabular-nums">
            ({records.length})
          </span>
        </span>
      }
      action={<GameHistoryLink gameId={gameId} />}
      className={cn("p-3.5", className)}
    >
      <GameHistoryList
        records={records.slice(0, limit)}
        replayFrom={`/games/${gameId}`}
      />
    </SurfacePanel>
  );
}
