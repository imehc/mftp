import { Plural, Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { History, Trophy } from "lucide-react";
import type { ReactNode } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { StateView, SurfacePanel } from "~/components/workbench";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { computeGameStats } from "../../hub/game-stats";
import { formatGameTime } from "../format-game-time";
import { useGameHistory } from "../storage/history";
import {
  GameHistoryClearButton,
  GameHistoryLink,
  GameHistoryList,
} from "./GameHistory";

/** 单人谜题共用的成绩抽屉：桌面右侧滑出、移动端底部抽屉，支持一键回放。 */
export function PuzzleHistorySheet({
  gameId,
  title,
  description,
  emptyTitle,
  emptyDescription,
  open,
  onOpenChange,
}: {
  gameId: string;
  title: ReactNode;
  description: ReactNode;
  emptyTitle: ReactNode;
  emptyDescription: ReactNode;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const desktop = useDesktopLayout();
  const records = useGameHistory(gameId);
  const stats = records.length > 0 ? computeGameStats(records) : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        showCloseButton={false}
        className={cn(
          "gap-0 p-0",
          desktop ? "w-full md:max-w-md" : "max-h-[85dvh] rounded-t-2xl",
        )}
      >
        <SheetHeader showCloseButton className="border-border/80 border-b">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {records.length > 0 ? (
            <>
              {stats ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="border-border/80 bg-card/70 flex flex-col gap-0.5 rounded-xl border px-3 py-2">
                    <span className="text-muted-foreground text-[11px]">
                      <Trans>完成次数</Trans>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">
                      <Plural value={stats.total} other="# 次" />
                    </span>
                  </div>
                  <div className="border-border/80 bg-card/70 flex flex-col gap-0.5 rounded-xl border px-3 py-2">
                    <span className="text-muted-foreground inline-flex items-center gap-1 text-[11px]">
                      <Trophy aria-hidden className="text-success size-3" />
                      <Trans>最佳用时</Trans>
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {stats.bestElapsedMs !== null
                        ? formatGameTime(stats.bestElapsedMs)
                        : "—"}
                    </span>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <GameHistoryLink gameId={gameId} />
                <GameHistoryClearButton gameId={gameId} />
              </div>

              <SurfacePanel variant="inset" className="px-2 py-1">
                <GameHistoryList
                  records={records.slice(0, 8)}
                  replayFrom={`/games/${gameId}`}
                />
              </SurfacePanel>
            </>
          ) : (
            <StateView
              kind="empty"
              icon={<History className="size-4" />}
              title={emptyTitle}
              description={emptyDescription}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
