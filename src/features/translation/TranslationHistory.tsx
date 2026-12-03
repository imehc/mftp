import { Trans, useLingui } from "@lingui/react/macro";
import { isTauri } from "@tauri-apps/api/core";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  History,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import type { TranslationHistoryEntry } from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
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
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "~/components/ui/input-group";
import { Spinner } from "~/components/ui/spinner";
import { describeError } from "~/lib/errors";
import {
  listenTranslationEvent,
  TRANSLATION_HISTORY_CHANGED,
} from "~/lib/events";
import {
  translationHistory,
  translationHistoryClear,
  translationHistoryDelete,
} from "~/lib/ipc";

import { languages } from "./languages";

const PAGE_SIZE = 30;

export function TranslationHistory() {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const label = t({
    comment: "翻译工具标题栏打开历史的按钮",
    message: "翻译历史",
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label}>
          <History aria-hidden="true" />
        </Button>
      </DialogTrigger>
      {open && <HistoryContents />}
    </Dialog>
  );
}

function HistoryContents() {
  const { t } = useLingui();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    search: string;
    page: number;
    revision: number;
    rows: TranslationHistoryEntry[] | null;
    error: unknown;
  } | null>(null);
  const current =
    result?.search === search &&
    result.page === page &&
    result.revision === revision
      ? result
      : null;
  const rows = current?.rows ?? null;
  const error = current?.error;
  const pageNumber = page + 1;
  const visibleCount = Math.min(rows?.length ?? 0, PAGE_SIZE);
  const hasNext = (rows?.length ?? 0) > PAGE_SIZE;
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
  const previousLabel = t`上一页`;
  const nextLabel = t`下一页`;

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

  useEffect(() => {
    // 搜索词和记录正文可能含私人内容，随弹窗销毁，不放入查询缓存。
    let active = true;
    const timer = setTimeout(
      () => {
        void translationHistory(search, page * PAGE_SIZE)
          .then((nextRows) => {
            if (!active) return;
            if (!nextRows.length && page > 0) setPage(page - 1);
            else
              setResult({
                search,
                page,
                revision,
                rows: nextRows,
                error: null,
              });
          })
          .catch((e) => {
            if (active)
              setResult({ search, page, revision, rows: null, error: e });
          });
      },
      search ? 150 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, page, revision]);

  function changeSearch(value: string) {
    setSearch(value);
    setPage(0);
    listBody.current?.scrollTo(0, 0);
  }

  function clearSearch() {
    changeSearch("");
    searchInput.current?.focus();
  }

  function changePage(value: number) {
    setPage(value);
    listBody.current?.scrollTo(0, 0);
  }

  async function confirm() {
    if (remove == null || saving) return;
    setSaving(true);
    try {
      if (remove === "all") {
        await translationHistoryClear();
        changePage(0);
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
    <DialogLayoutContent
      placement="responsive-sheet"
      className="min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-3 md:max-h-[85dvh] md:max-w-xl"
      aria-describedby={undefined}
    >
      <DialogLayoutHeader>
        <DialogTitle>
          <Trans>翻译历史</Trans>
        </DialogTitle>
      </DialogLayoutHeader>
      <div className="grid gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <InputGroup className="flex-1">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              ref={searchInput}
              type="search"
              value={search}
              aria-label={searchLabel}
              placeholder={searchLabel}
              className="[&::-webkit-search-cancel-button]:hidden"
              onChange={(event) => changeSearch(event.target.value)}
            />
          </InputGroup>
          {search ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={clearSearchLabel}
              title={clearSearchLabel}
              onClick={clearSearch}
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {visibleCount > 0 ? (
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-muted-foreground text-xs">
              {search ? (
                <Trans comment="翻译历史搜索命中列表的标题">搜索结果</Trans>
              ) : (
                <Trans comment="翻译历史默认列表的标题，记录按时间倒序">
                  最近记录
                </Trans>
              )}
            </p>
            <span className="text-muted-foreground text-xs tabular-nums">
              {page * PAGE_SIZE + 1}–{page * PAGE_SIZE + visibleCount}
            </span>
          </div>
        ) : null}
      </div>
      <DialogLayoutBody ref={listBody} className="app-scroll-safe-end min-w-0">
        {error != null ? (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive/5 text-destructive flex items-start justify-between gap-3 rounded-xl border p-3 text-sm"
          >
            <div className="flex min-w-0 items-start gap-2">
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span className="break-words">{describeError(error, t)}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => setRevision((n) => n + 1)}
            >
              <RotateCcw aria-hidden="true" />
              <Trans comment="翻译历史读取失败时重新加载列表">重试</Trans>
            </Button>
          </div>
        ) : rows == null ? (
          <div
            role="status"
            className="text-muted-foreground flex min-h-48 items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-sm"
          >
            <Spinner
              aria-hidden="true"
              className="motion-reduce:animate-none"
            />
            <Trans>加载中…</Trans>
          </div>
        ) : rows.length === 0 ? (
          <Empty className="bg-muted/20 min-h-56 border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <History aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>
                {search ? (
                  <Trans comment="原文和译文均无搜索命中时的标题">
                    没有匹配的翻译
                  </Trans>
                ) : (
                  <Trans comment="本机没有翻译历史时的标题">暂无翻译记录</Trans>
                )}
              </EmptyTitle>
              {search ? (
                <EmptyDescription>
                  <Trans>调整搜索内容后重试</Trans>
                </EmptyDescription>
              ) : null}
            </EmptyHeader>
            {search ? (
              <EmptyContent>
                <Button variant="outline" size="sm" onClick={clearSearch}>
                  <X aria-hidden="true" />
                  {clearSearchLabel}
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <ul className="bg-card divide-border min-w-0 divide-y rounded-xl border">
            {rows.slice(0, PAGE_SIZE).map((row) => (
              <li key={row.id} className="min-w-0">
                <HistoryRow row={row} onDelete={() => setRemove(row.id)} />
              </li>
            ))}
          </ul>
        )}
      </DialogLayoutBody>
      <DialogLayoutFooter className="flex-wrap items-center justify-between md:justify-between">
        <Button
          variant="ghost"
          size="sm"
          className="max-md:flex-none"
          disabled={!rows || (!rows.length && !search)}
          onClick={() => setRemove("all")}
        >
          <Trash2 aria-hidden="true" />
          <Trans comment="打开全部翻译历史的清空确认">清空历史</Trans>
        </Button>
        {page > 0 || hasNext ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={previousLabel}
              title={previousLabel}
              disabled={page === 0}
              onClick={() => changePage(page - 1)}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="app-description px-1 text-center tabular-nums">
              <Trans comment="翻译历史分页当前页，pageNumber 从 1 开始">
                第 {pageNumber} 页
              </Trans>
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={nextLabel}
              title={nextLabel}
              disabled={!hasNext}
              onClick={() => changePage(page + 1)}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </DialogLayoutFooter>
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
              variant="destructive"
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
    </DialogLayoutContent>
  );
}

function HistoryRow({
  row,
  onDelete,
}: {
  row: TranslationHistoryEntry;
  onDelete: () => void;
}) {
  const { t, i18n } = useLingui();
  const detailId = useId();
  const sourceLanguage = languages.find(
    (language) => language.value === row.sourceLanguage,
  );
  const targetLanguage = languages.find(
    (language) => language.value === row.targetLanguage,
  );
  const sourceLabel = sourceLanguage
    ? i18n._(sourceLanguage.label)
    : row.sourceLanguage;
  const targetLabel = targetLanguage
    ? i18n._(targetLanguage.label)
    : row.targetLanguage;
  const preview = row.translated || row.original;

  return (
    <details className="group min-w-0">
      <summary
        aria-controls={detailId}
        className="hover:bg-muted/50 focus-visible:ring-ring flex cursor-pointer list-none items-start gap-3 rounded-lg px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden"
      >
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="app-description flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="inline-flex min-w-0 items-center gap-1 font-medium">
                <span className="wrap-anywhere">{sourceLabel}</span>
                <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                <span className="wrap-anywhere">{targetLabel}</span>
              </span>
              {row.fromSelection ? (
                <Badge variant="secondary">
                  <Trans comment="翻译历史来源标签，表示从系统划词入口发起">
                    划词翻译
                  </Trans>
                </Badge>
              ) : null}
            </span>
            <time dateTime={new Date(row.createdAt).toISOString()}>
              {i18n.date(row.createdAt, {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </time>
          </span>
          <span
            dir="auto"
            className="line-clamp-2 text-sm wrap-anywhere group-open:hidden"
          >
            {preview}
          </span>
          {row.translated && row.translated !== row.original ? (
            <span
              dir="auto"
              className="app-description line-clamp-1 wrap-anywhere group-open:hidden"
            >
              {row.original}
            </span>
          ) : null}
          <span className="sr-only group-not-open:hidden">{preview}</span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
      </summary>
      <div id={detailId} className="bg-muted/30 grid gap-3 border-t p-3">
        <div className="grid gap-1.5">
          <p className="text-muted-foreground text-xs font-medium">
            <Trans comment="翻译历史详情中的源文本标签">原文</Trans>
          </p>
          <p
            dir="auto"
            className="text-muted-foreground text-sm wrap-anywhere whitespace-pre-wrap"
          >
            {row.original}
          </p>
        </div>
        <div className="grid gap-1.5">
          <p className="text-muted-foreground text-xs font-medium">
            <Trans comment="翻译历史详情中的翻译结果标签">译文</Trans>
          </p>
          <p dir="auto" className="text-sm wrap-anywhere whitespace-pre-wrap">
            {row.translated}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <CopyButton
            variant="outline"
            size="sm"
            value={row.translated}
            showLabel
            label={t({
              comment: "复制当前历史记录的译文",
              message: "复制译文",
            })}
          />
          <Button variant="ghost" size="sm" onClick={onDelete}>
            <Trash2 aria-hidden="true" />
            <Trans comment="打开单条翻译历史的删除确认">删除</Trans>
          </Button>
        </div>
      </div>
    </details>
  );
}
