import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { ArrowLeft, RefreshCw } from "lucide-react";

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
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { BackLink } from "~/features/navigation/BackLink";
import PoetryLocalManagement from "~/features/poetry/components/PoetryLocalManagement";
import { usePoetryLocalData } from "~/features/poetry/hooks/use-poetry-local-data";
import { formatBytes } from "~/lib/format";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import {
  CollectionCatalog,
  CollectionDownloadButton,
} from "./components/CollectionManagement";
import PoetrySyncStatus from "./components/PoetrySyncStatus";
import { usePoetryCollectionsManage } from "./hooks/use-poetry-collections-manage";
import PoetryPage, { useDesktopPoetryMaterial } from "./PoetryPage";
import {
  poetryManageReturnLink,
  type PoetryManageSearch,
} from "./reading-navigation";

function LibraryManagePage({
  search,
}: {
  /** 来源列表的查询上下文，返回时带回。 */
  search: PoetryManageSearch;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const localDataAvailable = isDesktopPlatform();
  const controller = usePoetryCollectionsManage();
  const localData = usePoetryLocalData(
    controller.selectedPendingIds,
    controller.busy,
    localDataAvailable,
  );
  const {
    pendingDelete,
    setPendingDelete,
    confirmDelete: handleDeleteConfirmed,
  } = controller;
  const pendingDeleteName = pendingDelete?.name;
  const toLocaleStringValue4 = pendingDelete?.poemCount.toLocaleString();
  const count = controller.installed.reduce(
    (sum, item) => sum + item.poemCount,
    0,
  );
  const totalBytes = controller.installed.reduce(
    (sum, item) => sum + Math.max(0, item.bytesUsed),
    0,
  );
  const splitWorkspace = localDataAvailable && desktop;

  const liquid = useDesktopPoetryMaterial();
  const glass = liquid && desktop;
  const { ref } = useMaterialScroll(liquid, {
    namespace: "poetry-manage",
    shellSelector: "[data-poetry-management]",
    scrollerSelector: "[data-poetry-resources]",
    topSelector: "[data-manage-bar]",
  });
  const backLink = (
    <Button variant={glass ? "outline" : "ghost"} size="icon-sm" asChild>
      <BackLink
        aria-label={t`返回古诗词`}
        title={t`返回古诗词`}
        {...poetryManageReturnLink(search)}
      >
        <ArrowLeft data-icon="inline-start" />
      </BackLink>
    </Button>
  );
  const downloadButton = (
    <CollectionDownloadButton
      count={controller.selectedPendingIds.length}
      disabled={
        controller.busy ||
        localData.busy ||
        controller.loading ||
        !!controller.error ||
        controller.selectedPendingIds.length === 0
      }
      onDownload={() => void controller.startSync()}
    />
  );
  return (
    <PoetryPage page="manage">
      <ToolPageHeader
        liquidToolbar
        desktopMode={glass ? "title-only" : "default"}
        showHome={false}
        title={<Trans>诗词数据管理</Trans>}
        leading={backLink}
        trailing={downloadButton}
      />

      <div
        ref={liquid ? ref : undefined}
        data-poetry-management={liquid ? "" : undefined}
        className={
          liquid ? "relative flex min-h-0 flex-1 flex-col" : "contents"
        }
      >
        <div
          data-manage-bar={liquid ? "" : undefined}
          className={liquid ? "relative z-2 shrink-0" : "contents"}
        >
          <div
            data-window-toolbar={glass ? "" : undefined}
            data-liquid-toolbar=""
            data-tauri-drag-region={glass ? "deep" : undefined}
            className={
              liquid
                ? "flex flex-wrap items-center gap-2 px-4 py-3 text-xs"
                : "border-border/80 bg-canvas/35 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs md:px-4"
            }
          >
            {glass ? backLink : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-muted-foreground flex items-baseline gap-1.5">
                <Trans>已安装</Trans>
                <span className="text-foreground font-mono font-medium tabular-nums">
                  {controller.installed.length}/{controller.collections.length}
                </span>
              </span>
              <span aria-hidden className="bg-border/80 h-3 w-px" />
              <span className="text-foreground font-mono font-medium tabular-nums">
                <Plural value={count} one="# 篇" other="# 篇" />
              </span>
              {totalBytes > 0 ? (
                <>
                  <span aria-hidden className="bg-border/80 h-3 w-px" />
                  <span className="text-muted-foreground font-mono tabular-nums">
                    {formatBytes(totalBytes)}
                  </span>
                </>
              ) : null}
            </div>

            <Button
              type="button"
              variant={liquid ? "outline" : "ghost"}
              className={liquid ? "ml-auto" : undefined}
              size={liquid ? "icon-sm" : "icon-xs"}
              disabled={controller.loading || controller.busy}
              aria-label={t`刷新`}
              title={t`刷新`}
              onClick={() => {
                controller.refresh();
                localData.refreshExtras();
              }}
            >
              <RefreshCw aria-hidden />
            </Button>
            {glass ? downloadButton : null}
          </div>

          {/* 全宽非悬浮同步状态条；无同步或终态已读时返回 null，零占位间隙。 */}
          <PoetrySyncStatus
            progress={controller.progress}
            collections={controller.collections}
            starting={controller.starting}
            className={
              liquid
                ? "mx-4 mb-3 shrink-0"
                : "shrink-0 rounded-none border-x-0 border-t-0"
            }
            onCancel={controller.cancelSync}
          />
        </div>
        {splitWorkspace ? (
          <div
            data-poetry-resources={liquid ? "" : undefined}
            className={
              liquid
                ? "app-scroll-safe-end min-h-0 min-w-0 flex-1 overflow-y-auto"
                : "flex min-h-0 min-w-0 flex-1 overflow-hidden"
            }
          >
            <div className="workbench-pane bg-background flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <CollectionCatalog
                controller={controller}
                extrasBusy={localData.busy}
                onImportLocal={() => void localData.importLocal()}
                scrollable={!liquid}
              />
            </div>
            <aside className="workbench-pane border-border/80 bg-canvas/45 app-scroll-safe-end w-88 shrink-0 overflow-y-auto overscroll-y-contain border-l lg:w-96">
              <PoetryLocalManagement
                localData={localData}
                syncBusy={controller.busy}
              />
            </aside>
          </div>
        ) : (
          <div
            data-poetry-resources={liquid ? "" : undefined}
            className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
          >
            <CollectionCatalog
              controller={controller}
              extrasBusy={localData.busy}
              onImportLocal={
                localDataAvailable
                  ? () => void localData.importLocal()
                  : undefined
              }
            />
            {localDataAvailable ? (
              <div className="border-border/80 bg-canvas/35 border-t">
                <PoetryLocalManagement
                  localData={localData}
                  syncBusy={controller.busy}
                />
              </div>
            ) : null}
          </div>
        )}

        {liquid ? <MaterialScrollEdges namespace="poetry-manage" /> : null}
      </div>
      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t`卸载合集`}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete
                ? t`将删除「${pendingDeleteName}」的全部本地数据（${toLocaleStringValue4} 篇）。此操作不可撤销。`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t`取消`}</AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              onClick={() => void handleDeleteConfirmed()}
            >
              {t`卸载`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PoetryPage>
  );
}

export default withLiquidPage(LibraryManagePage);
