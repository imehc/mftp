import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDownToLine,
  LoaderCircle,
  ScrollText,
  Trash2,
} from "lucide-react";
import { useState } from "react";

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
import { Switch } from "~/components/ui/switch";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";

import type { usePoetryLocalData } from "../hooks/use-poetry-local-data";
import { usePoetryLiquid } from "../poetry-material";
import TranslationPackManager from "./TranslationPackManager";

type LocalData = ReturnType<typeof usePoetryLocalData>;

/** 桌面端右侧扩展管理面板：全文索引开关、注释包与开放译文包。 */
export default function PoetryLocalManagement({
  localData,
  syncBusy,
}: {
  localData: LocalData;
  syncBusy: boolean;
}) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const [confirmDeleteAnnotations, setConfirmDeleteAnnotations] =
    useState(false);
  const {
    bodyIndex,
    annotationsCount,
    translationPacks,
    onPacksChange,
    extrasError,
    extrasLoading,
    refreshExtras,
    busy: extrasBusy,
    toggleBodyIndex,
    installAnnotations,
    deleteAnnotations,
  } = localData;
  const toLocaleStringValue2 = bodyIndex?.indexedPoems.toLocaleString();
  const toLocaleStringValue3 = annotationsCount?.toLocaleString();
  const busy = syncBusy || extrasBusy;

  return (
    <div className="flex flex-col gap-5 p-3.5 md:p-4">
      {extrasError ? (
        <InlineErrorBanner
          action={
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void refreshExtras()}
            >
              <Trans>重试</Trans>
            </Button>
          }
        >
          {describeError(extrasError, t)}
        </InlineErrorBanner>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-muted-foreground px-0.5 text-xs font-medium">
          <Trans>译文与本地语料</Trans>
        </h2>

        {extrasLoading ? (
          <div
            role="status"
            className="border-border/80 bg-surface text-muted-foreground flex items-center gap-2 rounded-lg border px-3.5 py-3 text-xs"
          >
            <LoaderCircle
              aria-hidden
              className="size-3.5 motion-safe:animate-spin"
            />
            <Trans>加载中…</Trans>
          </div>
        ) : (
          <div
            data-material-panel={liquid ? "" : undefined}
            className="border-border/80 bg-surface divide-border/60 divide-y overflow-hidden rounded-lg border"
          >
            <div className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <ScrollText
                    className="text-muted-foreground size-3.5 shrink-0"
                    aria-hidden
                  />
                  <span className="truncate">
                    <Trans>正文全文索引</Trans>
                  </span>
                </p>
                <p className="text-muted-foreground mt-0.5 truncate text-xs tabular-nums">
                  {bodyIndex?.enabled
                    ? t`已索引 ${toLocaleStringValue2} 篇`
                    : t`关闭时正文搜索较慢`}
                </p>
              </div>
              <Switch
                checked={bodyIndex?.enabled ?? false}
                disabled={busy}
                onCheckedChange={(checked) => void toggleBodyIndex(checked)}
                aria-label={t`正文全文索引`}
              />
            </div>

            <div className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      annotationsCount
                        ? "bg-primary"
                        : "bg-muted-foreground/40",
                    )}
                  />
                  <span className="truncate">
                    <Trans>注释包（译文 / 赏析）</Trans>
                  </span>
                </p>
                <p className="text-muted-foreground mt-0.5 truncate text-xs tabular-nums">
                  {annotationsCount
                    ? t`已安装 ${toLocaleStringValue3} 条，约 14MB`
                    : t`未安装；仅点击时下载，可随时删除`}
                </p>
              </div>
              {annotationsCount ? (
                <Button
                  type="button"
                  variant={liquid ? "destructive" : "ghost"}
                  materialBackdrop={liquid ? "scene" : undefined}
                  size="icon-xs"
                  disabled={busy}
                  aria-label={t`删除注释包`}
                  title={t`删除注释包`}
                  className={
                    liquid
                      ? "shrink-0"
                      : "text-muted-foreground hover:text-destructive shrink-0"
                  }
                  onClick={() => setConfirmDeleteAnnotations(true)}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="soft"
                  materialBackdrop={liquid ? "scene" : undefined}
                  size="xs"
                  disabled={busy}
                  className="shrink-0"
                  onClick={() => void installAnnotations()}
                >
                  <ArrowDownToLine data-icon="inline-start" aria-hidden />
                  <Trans>安装</Trans>
                </Button>
              )}
            </div>
          </div>
        )}
      </section>

      {!extrasLoading ? (
        <TranslationPackManager
          packs={translationPacks}
          disabled={busy}
          onChange={onPacksChange}
        />
      ) : null}

      <AlertDialog
        open={confirmDeleteAnnotations}
        onOpenChange={setConfirmDeleteAnnotations}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>删除注释包？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>删除后将移除本地译文与赏析，可随时重新安装。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t`取消`}</AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              onClick={() => {
                setConfirmDeleteAnnotations(false);
                void deleteAnnotations();
              }}
            >
              <Trans>删除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
