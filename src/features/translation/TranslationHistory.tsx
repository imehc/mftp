import { Trans, useLingui } from "@lingui/react/macro";
import { useVirtualizer } from "@tanstack/react-virtual";
import { isTauri } from "@tauri-apps/api/core";
import { cn } from "cn";
import { History, RotateCcw, Trash2, X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { TranslationHistoryEntry } from "~/bindings";
import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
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
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import {
  InlineErrorBanner,
  SearchInput,
  StateView,
} from "~/components/workbench";
import {
  useLiquidPageActive,
  useLiquidPageScope,
} from "~/components/workbench/LiquidPageScope";
import { describeError } from "~/lib/errors";
import {
  listenTranslationEvent,
  TRANSLATION_HISTORY_CHANGED,
} from "~/lib/events";
import { translationHistoryClear, translationHistoryDelete } from "~/lib/ipc";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { HistoryRow } from "./TranslationHistoryRow";
import { useTranslationHistory } from "./use-translation-history";

export function TranslationHistory({
  onUseEntry,
  open,
  onOpenChange,
  returnFocusRef,
  id,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  id: string;
  onUseEntry?: (entry: TranslationHistoryEntry) => void;
}) {
  const page = useLiquidPageScope();
  const liquid = useLiquidPageActive();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        id={id}
        side="right"
        materialVariant={page ? "panel" : "control"}
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          if (!returnFocusRef.current?.isConnected) return;
          event.preventDefault();
          returnFocusRef.current.focus({ preventScroll: true });
        }}
        className={cn(
          "flex w-full max-w-full flex-col gap-0 md:max-w-lg",
          liquid && "overflow-hidden",
        )}
      >
        <HistoryContents
          liquid={liquid}
          onUseEntry={
            onUseEntry
              ? (entry) => {
                  onUseEntry(entry);
                  onOpenChange(false);
                }
              : undefined
          }
        />
      </SheetContent>
    </Sheet>
  );
}

function HistoryContents({
  onUseEntry,
  liquid,
}: {
  liquid: boolean;
  onUseEntry?: (entry: TranslationHistoryEntry) => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const history = useTranslationHistory(search, revision);
  const { rows, error } = history;
  const visibleCount = rows?.length ?? 0;
  const searchInput = useRef<HTMLInputElement>(null);
  const listBody = useRef<HTMLDivElement>(null);
  const searchLabel = t({
    comment: "翻译历史的搜索框标签",
    message: "搜索原文或译文",
  });
  const clearSearchLabel = t({
    comment: "清除翻译历史的搜索条件",
    message: "清除搜索",
  });

  const showClearLabel = desktop && !liquid;
  const clearLabel = t({
    comment: "打开全部翻译历史的清空确认",
    message: "清空历史",
  });
  const [remove, setRemove] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    const unsubscribe = listenTranslationEvent(
      TRANSLATION_HISTORY_CHANGED,
      () => setRevision((n) => n + 1),
    );
    return () => {
      void unsubscribe.then((fn) => fn()).catch(() => {});
    };
  }, []);

  function changeSearch(value: string) {
    setSearch(value);
    listBody.current?.scrollTo(0, 0);
  }

  function clearSearch() {
    changeSearch("");
    searchInput.current?.focus();
  }

  async function confirm() {
    if (remove == null || saving) return;
    setSaving(true);
    try {
      if (remove === "all") {
        await translationHistoryClear();
        listBody.current?.scrollTo(0, 0);
      } else {
        await translationHistoryDelete(remove);
      }
      setRemove(null);
      setRevision((n) => n + 1);
    } catch (e) {
      toast.error(describeError(e, t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SheetHeader
        showCloseButton={!liquid}
        className="border-border/80 border-b"
        actions={
          <>
            <Button
              variant={liquid ? "destructive" : "ghost"}
              materialBackdrop={liquid ? "scene" : undefined}
              size={liquid ? "icon" : desktop ? "xs" : "icon-sm"}
              aria-label={showClearLabel ? undefined : clearLabel}
              title={liquid || showClearLabel ? undefined : clearLabel}
              className={cn(
                !liquid &&
                  "text-muted-foreground hover:text-destructive shrink-0",
              )}
              disabled={!rows || (!rows.length && !search)}
              onClick={() => setRemove("all")}
            >
              <Trash2
                data-icon={showClearLabel ? "inline-start" : undefined}
                aria-hidden="true"
              />
              {showClearLabel ? clearLabel : null}
            </Button>
            {liquid ? (
              <SheetClose asChild>
                <Button
                  variant="outline"
                  materialBackdrop={liquid ? "scene" : undefined}
                  size="icon"
                  aria-label={t`关闭`}
                  title={liquid ? undefined : t`关闭`}
                >
                  <X />
                </Button>
              </SheetClose>
            ) : null}
          </>
        }
      >
        <SheetTitle>
          <Trans>翻译历史</Trans>
        </SheetTitle>
        <SheetDescription className="sr-only">
          <Trans>浏览、搜索或清空本机翻译历史记录</Trans>
        </SheetDescription>
      </SheetHeader>

      <div
        data-search-toolbar={liquid ? "" : undefined}
        data-liquid-toolbar=""
        className="border-border/70 flex shrink-0 flex-col gap-2 border-b px-4 py-2.5"
      >
        <SearchInput
          materialVariant={liquid ? "field" : "control"}
          ref={searchInput}
          value={search}
          aria-label={searchLabel}
          placeholder={searchLabel}
          clearLabel={clearSearchLabel}
          onValueChange={changeSearch}
          onClear={clearSearch}
        />
        {visibleCount > 0 ? (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <p className="text-muted-foreground">
              {search ? (
                <Trans comment="翻译历史搜索命中列表的标题">搜索结果</Trans>
              ) : (
                <Trans comment="翻译历史默认列表的标题，记录按时间倒序">
                  最近记录
                </Trans>
              )}
            </p>
            <span className="text-muted-foreground font-mono tabular-nums">
              1–{visibleCount}
            </span>
          </div>
        ) : null}
      </div>

      <div
        ref={listBody}
        data-translation-history={liquid ? "" : undefined}
        className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto px-3 py-3"
      >
        {rows == null && !error ? (
          <StateView
            kind="loading"
            className="min-h-56"
            title={<Trans>加载中…</Trans>}
          />
        ) : rows?.length === 0 ? (
          <StateView
            kind="empty"
            className="min-h-56"
            icon={<History className="size-4" aria-hidden="true" />}
            title={
              search ? (
                <Trans comment="原文和译文均无搜索命中时的标题">
                  没有匹配的翻译
                </Trans>
              ) : (
                <Trans comment="本机没有翻译历史时的标题">暂无翻译记录</Trans>
              )
            }
            description={search ? <Trans>调整搜索内容后重试</Trans> : undefined}
            action={
              search ? (
                <Button variant="soft" size="sm" onClick={clearSearch}>
                  <X data-icon="inline-start" aria-hidden="true" />
                  {clearSearchLabel}
                </Button>
              ) : undefined
            }
          />
        ) : rows ? (
          <HistoryRows
            liquid={liquid}
            key={`${search}:${revision}`}
            rows={rows}
            scrollRef={listBody}
            onDelete={setRemove}
            onUseEntry={onUseEntry}
          />
        ) : null}

        {error != null ? (
          <InlineErrorBanner
            className="mt-2"
            action={
              <Button variant="outline" size="xs" onClick={history.retry}>
                {desktop ? (
                  <RotateCcw data-icon="inline-start" aria-hidden="true" />
                ) : null}
                <Trans comment="翻译历史读取失败时重新加载列表">重试</Trans>
              </Button>
            }
          >
            {describeError(error, t)}
          </InlineErrorBanner>
        ) : null}

        {rows && history.loading ? (
          <div
            role="status"
            className="text-muted-foreground flex justify-center gap-2 py-3 text-xs"
          >
            <Spinner className="size-3.5" />
            <Trans>加载中…</Trans>
          </div>
        ) : null}

        <ScrollLoadTrigger
          enabled={history.hasMore && !history.loading && !error && !saving}
          cursor={history.cursor}
          onLoadMore={history.loadMore}
        />
      </div>

      <AlertDialog
        open={remove != null}
        onOpenChange={(v) => {
          if (!v && !saving) setRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {remove === "all" ? t`清空全部翻译历史？` : t`删除这条翻译？`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>删除后无法恢复。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              variant={liquid ? "default" : "destructive"}
              onClick={(e) => {
                e.preventDefault();
                void confirm();
              }}
            >
              <Trans comment="确认永久删除翻译历史的按钮">删除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function HistoryRows({
  liquid,
  rows,
  scrollRef,
  onDelete,
  onUseEntry,
}: {
  liquid: boolean;
  rows: TranslationHistoryEntry[];
  scrollRef: RefObject<HTMLDivElement | null>;
  onDelete(id: string): void;
  onUseEntry?: (entry: TranslationHistoryEntry) => void;
}) {
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (index) => rows[index].id,
    estimateSize: () => 128,
    overscan: 5,
  });
  useVirtualizerFontSize(virtualizer);

  return (
    <ul
      className="border-border bg-card relative min-w-0 overflow-hidden rounded-xl border"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((item) => (
        <li
          key={item.key}
          ref={virtualizer.measureElement}
          data-index={item.index}
          className="border-border/70 absolute top-0 left-0 w-full min-w-0 border-b last:border-b-0"
          style={{ transform: `translateY(${item.start}px)` }}
        >
          <HistoryRow
            liquid={liquid}
            row={rows[item.index]}
            onDelete={() => onDelete(rows[item.index].id)}
            onUse={onUseEntry ? () => onUseEntry(rows[item.index]) : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
