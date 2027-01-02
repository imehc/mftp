import "./vault-material.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { KeyRound, Plus } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";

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
import {
  InlineErrorBanner,
  SplitWorkbench,
  StateView,
} from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { useNativeBackGuard } from "~/features/navigation/native-back-guard";
import { describeError } from "~/lib/errors";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";
import type { VaultEntry, VaultEntryInput } from "~/types";

import { useVault } from "./use-vault";
import { ALL_CATEGORIES } from "./vault-utils";
import VaultFilters from "./VaultFilters";
import VaultInspector from "./VaultInspector";
import VaultMasterList from "./VaultMasterList";

/**
 * 密码本（主从分栏工作台）：
 * 桌面端左栏高密度账号列表 + 右栏详情/原位编辑；移动端列表与详情自然切换。
 */
function VaultTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const desktopPlatform = isDesktopPlatform();
  const material = useSettingsStore((state) => state.material);
  const liquid = desktopPlatform && material === "liquid";
  const { ref } = useMaterialScroll(liquid, {
    namespace: "vault-list",
    shellSelector: "[data-vault-page]",
    scrollerSelector: "[data-vault-list]",
    topSelector: "[data-vault-toolbar]",
  });
  const c = useVault();
  const inlineSort = liquid && desktop;
  // 顺序在松手时直接写入。等待回执期间仍可切换排序或打开表单，写入继续串行。
  const toolbarBusy = c.busy && !(inlineSort && c.savingOrder);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<
    "view" | "edit" | "create"
  >("view");
  const [mobileDetail, setMobileDetail] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  const hasFilters =
    c.search.trim().length > 0 || c.category !== ALL_CATEGORIES;

  // 编辑目标独立于筛选和材质，切换外观时保留原节点与草稿。
  const activeEntry =
    inspectorMode === "edit" && c.editing
      ? c.editing
      : (c.filtered.find((item) => item.id === selectedId) ??
        (desktop ? (c.filtered[0] ?? null) : null));

  function guardLeaveEdit(action: () => void) {
    if (
      (inspectorMode === "edit" || inspectorMode === "create") &&
      editorDirty
    ) {
      setPendingLeave(() => action);
      return;
    }
    action();
  }

  // 窄窗删除当前账号后回列表，空库和无匹配时只展示一个状态。
  const listOnly =
    liquid && c.filtered.length === 0 && inspectorMode === "view";
  const showDetail =
    mobileDetail && (!liquid || !!activeEntry || inspectorMode !== "view");
  const mobileSubView = !desktop && showDetail;
  useNativeBackGuard(mobileSubView);
  const handleMobileBack = useEffectEvent(() => {
    guardLeaveEdit(() => {
      setEditorDirty(false);
      setInspectorMode("view");
      setMobileDetail(false);
    });
  });

  useEffect(() => {
    if (!mobileSubView) return;

    const listener = (event: KeyboardEvent) => {
      if (event.key !== "BrowserBack" || event.defaultPrevented) return;
      event.preventDefault();
      handleMobileBack();
    };

    document.addEventListener("keydown", listener, { capture: true });
    return () =>
      document.removeEventListener("keydown", listener, { capture: true });
  }, [mobileSubView]);

  function clearFilters() {
    c.setSearch("");
    c.setCategory(ALL_CATEGORIES);
    c.setSorting(false);
  }

  // 首行也可能是筛选或删除后的默认选中项。列表变化前先记住正在查看的账号。
  function rememberSelection() {
    if (inlineSort && inspectorMode === "view" && activeEntry) {
      setSelectedId(activeEntry.id);
    }
  }

  function toggleSorting() {
    if (!c.sorting) {
      rememberSelection();
      c.setSearch("");
      c.setCategory(ALL_CATEGORIES);
    }
    c.setSorting(!c.sorting);
  }

  function startCreate() {
    guardLeaveEdit(() => {
      c.setSorting(false);
      c.edit(null);
      setEditorDirty(false);
      setInspectorMode("create");
      setMobileDetail(true);
    });
  }

  function startEdit(entry: VaultEntry) {
    setSelectedId(entry.id);
    c.edit(entry);
    setEditorDirty(false);
    setInspectorMode("edit");
    setMobileDetail(true);
  }

  async function handleSubmit(input: VaultEntryInput) {
    const saved = await c.submit(input);
    if (saved) {
      setSelectedId(saved.id);
      setEditorDirty(false);
      setInspectorMode("view");
    }
  }

  const action =
    c.sorting && !inlineSort ? (
      <Button
        variant="soft"
        size={liquid ? "default" : "sm"}
        className={liquid ? "ml-auto" : undefined}
        disabled={c.busy}
        onClick={() => c.setSorting(false)}
      >
        <Trans>完成排序</Trans>
      </Button>
    ) : (
      <Button
        variant={liquid || desktop ? "soft" : "ghost"}
        className={liquid ? "ml-auto" : undefined}
        size={liquid ? "default" : desktop ? "sm" : "icon-sm"}
        aria-label={t`新建账号`}
        title={t`新建账号`}
        disabled={toolbarBusy || c.loading || !!c.error}
        onClick={startCreate}
      >
        <Plus data-icon={liquid || desktop ? "inline-start" : undefined} />
        {liquid || desktop ? <Trans>新建账号</Trans> : null}
      </Button>
    );
  const errorBanner = c.error ? (
    <InlineErrorBanner
      action={
        <Button
          variant="outline"
          size="xs"
          onClick={() => void c.reload()}
          disabled={c.loading}
        >
          <Trans>重试</Trans>
        </Button>
      }
    >
      {describeError(c.error, t)}
    </InlineErrorBanner>
  ) : null;
  const title = <Trans>密码本</Trans>;
  const workspace = (
    <main
      ref={liquid ? ref : undefined}
      data-vault-page={liquid ? "" : undefined}
      data-material-paint-region={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className={cn(
        "ui-density-adaptive text-foreground flex h-full min-h-0 flex-col overflow-hidden",
        liquid ? "relative" : "bg-background",
      )}
    >
      {liquid && !desktop ? (
        <h1 className="sr-only">{title}</h1>
      ) : desktop || !mobileDetail ? (
        <ToolPageHeader
          liquidToolbar
          title={title}
          desktopMode={liquid ? "title-only" : "default"}
          trailing={liquid ? undefined : action}
        />
      ) : null}

      {!liquid && errorBanner ? (
        <div className="border-border/80 shrink-0 border-b px-3 py-2 md:px-4">
          {errorBanner}
        </div>
      ) : null}

      <SplitWorkbench
        masterWidth="md"
        mobileView={showDetail ? "detail" : "master"}
        masterClassName={
          liquid
            ? cn(
                "md:border-r-0",
                listOnly ? "md:w-full lg:w-full" : "vault-master",
              )
            : undefined
        }
        detailClassName={listOnly ? "md:hidden" : undefined}
        master={
          <>
            <VaultFilters
              controller={c}
              desktop={desktop}
              liquid={liquid}
              action={action}
              sortDisabled={
                toolbarBusy ||
                c.loading ||
                (c.entries.length < 2 && !(inlineSort && c.sorting))
              }
              onClearFilters={clearFilters}
              onToggleSorting={toggleSorting}
            />
            {liquid && errorBanner ? (
              <div className="vault-state">{errorBanner}</div>
            ) : c.loading && c.entries.length === 0 ? (
              <StateView
                kind="loading"
                className={liquid ? "vault-state flex-1" : "flex-1"}
                title={<Trans>加载中…</Trans>}
              />
            ) : c.filtered.length > 0 ? (
              <VaultMasterList
                liquid={liquid}
                entries={c.filtered}
                selectedId={
                  liquid && inspectorMode === "create"
                    ? null
                    : (activeEntry?.id ?? null)
                }
                showHandles={inlineSort ? c.sorting : c.canSort}
                sortable={c.canSort}
                onSelect={(id) => {
                  guardLeaveEdit(() => {
                    setSelectedId(id);
                    setEditorDirty(false);
                    setInspectorMode("view");
                    setMobileDetail(true);
                  });
                }}
                onReorder={(active, over) => {
                  rememberSelection();
                  return c.reorder(active, over);
                }}
              />
            ) : (
              <StateView
                kind="empty"
                className={liquid ? "vault-state flex-1" : "flex-1"}
                icon={<KeyRound className="size-4" />}
                title={
                  c.entries.length ? (
                    <Trans>无匹配结果</Trans>
                  ) : (
                    <Trans>暂无账号</Trans>
                  )
                }
                action={
                  hasFilters ? (
                    <Button variant="soft" size="sm" onClick={clearFilters}>
                      <Trans>清除筛选</Trans>
                    </Button>
                  ) : !liquid && c.entries.length === 0 ? (
                    <Button variant="soft" size="sm" onClick={startCreate}>
                      <Plus data-icon="inline-start" />
                      <Trans>新建账号</Trans>
                    </Button>
                  ) : undefined
                }
              />
            )}
          </>
        }
        detail={
          <VaultInspector
            liquid={liquid}
            entry={activeEntry}
            mode={inspectorMode}
            categories={c.categories}
            busy={inspectorMode === "view" ? toolbarBusy : c.busy}
            showBack={!desktop}
            onBack={() =>
              guardLeaveEdit(() => {
                setEditorDirty(false);
                setInspectorMode("view");
                setMobileDetail(false);
              })
            }
            onStartCreate={startCreate}
            onStartEdit={startEdit}
            onDirtyChange={setEditorDirty}
            onCancelEdit={() => {
              setEditorDirty(false);
              setInspectorMode("view");
              if (!desktop && !activeEntry) setMobileDetail(false);
            }}
            onSubmit={handleSubmit}
            onDelete={(target) => c.setDeleting(target)}
          />
        }
      />

      <AlertDialog
        open={!!c.deleting}
        onOpenChange={(open) => {
          if (!open && !c.busy) c.setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>删除该账号？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>{c.deleting?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={c.busy}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              disabled={c.busy}
              onClick={(event) => {
                event.preventDefault();
                void c.remove();
              }}
            >
              <Trans>删除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingLeave !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLeave(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>放弃未保存的修改？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>当前表单内容尚未保存，离开后将丢失。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>继续编辑</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const action = pendingLeave;
                setPendingLeave(null);
                setEditorDirty(false);
                action?.();
              }}
            >
              <Trans>放弃</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );

  if (!desktopPlatform) return workspace;
  return (
    <MaterialPaintBoundary
      generation="vault"
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-vault-page]"
    >
      {workspace}
    </MaterialPaintBoundary>
  );
}

export default withLiquidPage(VaultTool);
