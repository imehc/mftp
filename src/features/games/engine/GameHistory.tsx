import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowUpRight, ChevronRight, History } from "lucide-react";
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
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { describeError } from "~/lib/errors";

import {
  type HistoryCells,
  summarizeHistory,
} from "../history/history-summary";
import { ReplayHistoryAction } from "../replay/ReplayHistoryAction";
import {
  clearGameHistoryWithReplays,
  type GameHistoryRecord,
  useGameHistory,
} from "./history";

/** 历史列表与详情使用同一摘要投影，避免最近记录和全部记录含义不一致。 */
export function GameHistoryList<P = unknown>({
  records,
  renderRecord,
}: {
  records: GameHistoryRecord<P>[];
  renderRecord?(payload: P): HistoryCells;
}) {
  const { i18n } = useLingui();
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
  const cells = (record: GameHistoryRecord<P>) =>
    renderRecord?.(record.payload) ?? summarizeHistory(record);
  const detail = selected ? cells(selected) : null;
  return (
    <>
      <ul className="divide-border flex min-w-0 flex-col divide-y">
        {records.map((record) => {
          const item = cells(record);
          return (
            <li key={record.id} className="min-w-0">
              <button
                type="button"
                onClick={() => setSelectedId(record.id)}
                // 将读屏文字约束在行内，避免绝对定位越过列表撑大根页面。
                className="hover:bg-accent focus-visible:ring-ring relative flex min-h-[max(44px,2.75rem)] w-full min-w-0 items-center gap-3 rounded-lg px-2 py-3 text-left outline-none focus-visible:ring-2 motion-safe:transition-colors motion-safe:duration-150"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span
                        className={cn(
                          "font-semibold",
                          item.tone === "success" && "text-success",
                        )}
                      >
                        {item.result}
                      </span>
                      {item.title ? (
                        <span className="font-medium">{item.title}</span>
                      ) : null}
                    </span>
                    {item.metric ? (
                      <span className="max-w-full font-medium break-words tabular-nums">
                        {item.metric}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="min-w-0 wrap-anywhere">
                      {item.details}
                    </span>
                    <time
                      className="shrink-0 tabular-nums"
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
                <ChevronRight
                  aria-hidden
                  className="text-muted-foreground size-4 shrink-0"
                />
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <DialogLayoutContent placement="center" aria-describedby={undefined}>
          <DialogLayoutHeader>
            <DialogTitle>
              <Trans>对局详情</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          <DialogLayoutBody>
            {selected && detail ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <p className="text-base font-semibold">
                    {detail.title ? <>{detail.title} · </> : null}
                    {detail.result}
                  </p>
                  <p className="app-description">
                    {fullDate.format(selected.finishedAt)}
                  </p>
                </div>
                <p className="text-sm">{detail.details}</p>
                {detail.facts?.length ? (
                  <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 text-sm">
                    {detail.facts.map((fact, index) => (
                      <div key={index} className="contents">
                        <dt className="text-muted-foreground">{fact.label}</dt>
                        <dd className="min-w-0 text-right break-words tabular-nums">
                          {fact.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : detail.metric ? (
                  <p className="text-sm font-medium tabular-nums">
                    {detail.metric}
                  </p>
                ) : null}
                <ReplayHistoryAction record={selected} />
              </div>
            ) : null}
          </DialogLayoutBody>
        </DialogLayoutContent>
      </Dialog>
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
              {error ? (
                describeError(error, t)
              ) : gameId ? (
                <Trans>此游戏在本机的历史记录将被清空，无法恢复。</Trans>
              ) : (
                <Trans>所有小游戏在本机的已完成记录将被清空，无法恢复。</Trans>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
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
  renderRecord,
  className,
}: {
  gameId: string;
  renderRecord?(payload: P): HistoryCells;
  className?: string;
}) {
  const records = useGameHistory<P>(gameId);
  if (!records.length) return null;
  return (
    <section className={cn("flex min-w-0 flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <History className="text-muted-foreground size-4" aria-hidden />
          <Trans>最近对局</Trans>
        </h2>
        <div className="flex items-center gap-2">
          {records.length ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              <Plural value={records.length} other="# 条记录" />
            </span>
          ) : null}
          <GameHistoryLink gameId={gameId} />
        </div>
      </div>
      <GameHistoryList
        records={records.slice(0, 4)}
        renderRecord={renderRecord}
      />
    </section>
  );
}
