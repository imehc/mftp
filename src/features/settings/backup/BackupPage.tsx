import { Trans, useLingui } from "@lingui/react/macro";
import { useBlocker } from "@tanstack/react-router";
import { ArrowLeft, Download, LoaderCircle, Upload } from "lucide-react";
import { toast } from "sonner";

import AppPageContent from "~/components/AppPageContent";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { ToolPageHeader } from "~/components/ToolPageHeader";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { BackLink } from "~/features/navigation/BackLink";
import { useNativeBackGuard } from "~/features/navigation/native-back-guard";
import { describeError } from "~/lib/errors";

import { SettingsScrollEdges } from "../SettingsScrollArea";
import { useSettingsScroll } from "../use-settings-scroll";
import ExportPanel from "./ExportPanel";
import ImportPanel from "./ImportPanel";
import { useBackup } from "./use-backup";

/**
 * 数据导入与导出页：
 * 与其余设置子页共用 max-w-2xl 单列和 SettingsGroup，
 * 液态模式复用共享分段页签，操作条与正文保持同一视觉轴线。
 */
function BackupPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const scrollRef = useSettingsScroll(liquid);
  const c = useBackup();
  const selectedCount = c.selected.size;
  useNativeBackGuard(c.busy);
  useBlocker({
    shouldBlockFn: () => {
      if (c.busy) toast.info(t`正在处理备份，请稍候`);
      return c.busy;
    },
    enableBeforeUnload: c.busy,
  });

  const inner = (
    <>
      {!embedded ? (
        <ToolPageHeader
          liquidToolbar
          showHome={false}
          title={<Trans>数据导入与导出</Trans>}
          leading={
            <Button variant="ghost" size="icon-sm" disabled={c.busy} asChild>
              <BackLink
                to="/settings"
                search={{}}
                aria-label={t`返回设置`}
                aria-disabled={c.busy}
                tabIndex={c.busy ? -1 : undefined}
                className={
                  c.busy ? "pointer-events-none opacity-50" : undefined
                }
              >
                <ArrowLeft />
              </BackLink>
            </Button>
          }
        />
      ) : null}

      <Tabs
        data-settings-backup-body=""
        value={c.tab}
        onValueChange={c.changeTab}
        className="min-h-0 flex-1 gap-0"
      >
        <div
          data-settings-backup-tabs=""
          data-liquid-toolbar=""
          data-settings-scroll-tabs=""
          className="border-border/80 shrink-0 border-b px-3 md:px-4"
        >
          <div className="mx-auto w-full max-w-2xl">
            <TabsList
              variant={liquid ? "default" : "line"}
              size={liquid ? "md" : undefined}
              className="h-10"
            >
              <TabsTrigger value="export" disabled={c.busy} className="text-xs">
                <Trans>导出</Trans>
              </TabsTrigger>
              <TabsTrigger value="import" disabled={c.busy} className="text-xs">
                <Trans>导入</Trans>
              </TabsTrigger>
            </TabsList>
          </div>
        </div>

        <div
          data-settings-backup-content=""
          data-settings-scroll-content=""
          className="relative flex min-h-0 min-w-0 flex-1"
        >
          <AppPageContent bottomInset="page" horizontalScroll={false}>
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
              {c.error && !c.confirmOverwrite ? (
                <InlineErrorBanner>
                  {describeError(c.error, t)}
                </InlineErrorBanner>
              ) : null}
              <TabsContent value="export">
                <ExportPanel controller={c} />
              </TabsContent>
              <TabsContent value="import">
                <ImportPanel controller={c} />
              </TabsContent>
            </div>
          </AppPageContent>
        </div>
      </Tabs>

      <footer
        data-settings-backup-footer=""
        data-settings-scroll-footer=""
        className="border-border/80 bg-canvas/55 shrink-0 border-t px-3 py-2.5 pb-[max(0.625rem,var(--safe-bottom,0px))] md:px-4"
      >
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {c.tab === "export" ? (
            <>
              {c.busy && c.statusLabel ? (
                <span
                  role="status"
                  className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs tabular-nums"
                >
                  <LoaderCircle
                    aria-hidden
                    className="size-3.5 shrink-0 motion-safe:animate-spin"
                  />
                  <span className="truncate">{c.statusLabel}</span>
                </span>
              ) : (
                <span className="text-muted-foreground text-xs tabular-nums">
                  <Trans>已选 {selectedCount} 项模块</Trans>
                </span>
              )}
              <Button
                size="sm"
                disabled={c.busy || !c.selected.size || c.passwordInvalid}
                onClick={() => void c.exportBackup()}
              >
                <Download data-icon="inline-start" />
                {c.busy ? (
                  <Trans>正在导出…</Trans>
                ) : (
                  <Trans>导出所选数据</Trans>
                )}
              </Button>
            </>
          ) : c.report ? (
            <>
              <span className="text-muted-foreground text-xs">
                <Trans>备份数据已写入本机</Trans>
              </span>
              <Button
                variant="soft"
                size="sm"
                disabled={c.busy}
                onClick={c.clearFile}
              >
                <Trans>导入其他文件</Trans>
              </Button>
            </>
          ) : (
            <>
              {c.busy && c.statusLabel ? (
                <span
                  role="status"
                  className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs tabular-nums"
                >
                  <LoaderCircle
                    aria-hidden
                    className="size-3.5 shrink-0 motion-safe:animate-spin"
                  />
                  <span className="truncate">{c.statusLabel}</span>
                </span>
              ) : (
                <span className="text-muted-foreground min-w-0 truncate text-xs">
                  {c.file ? c.file.name : <Trans>尚未选择备份文件</Trans>}
                </span>
              )}
              <div className="flex shrink-0 items-center gap-1.5 [[data-material=liquid]_&]:gap-2">
                {c.file ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={c.busy}
                    onClick={c.clearFile}
                  >
                    <Trans>清除</Trans>
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  disabled={
                    c.busy ||
                    c.picking ||
                    !c.file ||
                    (c.file.preview.encrypted && !c.importPassword)
                  }
                  onClick={c.submitImport}
                >
                  <Upload data-icon="inline-start" />
                  {c.busy ? <Trans>正在导入…</Trans> : <Trans>确认导入</Trans>}
                </Button>
              </div>
            </>
          )}
        </div>
      </footer>

      <SettingsScrollEdges bottom />

      <AlertDialog
        open={c.confirmOverwrite}
        onOpenChange={(open) => {
          if (!c.busy) c.setConfirmOverwrite(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>覆盖已有数据？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>
                将删除备份所涉及模块中的现有记录，再写入备份内容。此操作无法撤销，请确认已保留需要的数据。
              </Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {c.busy && c.statusLabel ? (
            <div
              role="status"
              className="text-muted-foreground flex items-center gap-2 text-xs tabular-nums"
            >
              <LoaderCircle
                aria-hidden
                className="size-3.5 shrink-0 motion-safe:animate-spin"
              />
              <span>{c.statusLabel}</span>
            </div>
          ) : null}
          {c.error ? (
            <InlineErrorBanner>{describeError(c.error, t)}</InlineErrorBanner>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={c.busy}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={c.busy}
              onClick={(e) => {
                e.preventDefault();
                void c.importBackup();
              }}
            >
              <Trans>确认覆盖</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  if (embedded) {
    return (
      <div
        ref={scrollRef}
        data-settings-backup=""
        data-settings-scroll-area=""
        data-settings-scroll-effects={liquid ? "" : undefined}
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        {inner}
      </div>
    );
  }

  return (
    <main
      ref={scrollRef}
      data-settings-backup=""
      data-settings-scroll-shell=""
      data-settings-scroll-area=""
      data-settings-scroll-effects={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      {inner}
    </main>
  );
}

export default withLiquidPage(BackupPage);
