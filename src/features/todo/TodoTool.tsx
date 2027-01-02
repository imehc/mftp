import "./todo-material.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowLeft, ListTodo, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import ActivityEntry from "~/features/activity/ActivityEntry";
import { BackLink } from "~/features/navigation/BackLink";
import { describeError } from "~/lib/errors";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { useTodo } from "./hooks/use-todo";
import { TodoNoteImages } from "./notes/use-note-image";
import {
  ALL_TODO_CATEGORIES,
  ALL_TODO_PRIORITIES,
  type TodoView,
} from "./todo-utils";
import TodoFilters from "./TodoFilters";
import TodoInspectorPane from "./TodoInspectorPane";
import TodoItemDialog from "./TodoItemDialog";
import TodoList from "./TodoList";

function TodoTool() {
  return (
    <TodoNoteImages>
      <TodoWorkspace />
    </TodoNoteImages>
  );
}

function TodoWorkspace() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const desktopPlatform = isDesktopPlatform();
  const liquid =
    useSettingsStore((state) => state.material === "liquid") && desktopPlatform;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const {
    items,
    summaries,
    summaryError,
    loading,
    loadError,
    retry,
    query,
    setQuery,
    category,
    setCategory,
    priority,
    setPriority,
    priorities,
    view,
    setView,
    categories,
    itemsByView,
    filteredItems,
    dialogOpen,
    setDialogOpen,
    editing,
    edit,
    saving,
    deleteError,
    deleting,
    setDeleting,
    pendingIds,
    handleSubmit,
    handleToggle,
    handleToggleAbandon,
    handleDelete,
  } = useTodo();

  const hasFilters =
    query.trim().length > 0 ||
    category !== ALL_TODO_CATEGORIES ||
    priority !== ALL_TODO_PRIORITIES;

  const selectedItem =
    filteredItems.find((item) => item.id === selectedId) ??
    filteredItems[0] ??
    null;

  function clearFilters() {
    setQuery("");
    setCategory(ALL_TODO_CATEGORIES);
    setPriority(ALL_TODO_PRIORITIES);
  }

  const showInspector =
    desktop && !loading && !loadError && filteredItems.length > 0;

  const { ref, topInset } = useMaterialScroll(liquid && !summaryError, {
    namespace: "todo-list",
    shellSelector: "[data-todo-page]",
    scrollerSelector: "[data-todo-list]",
    topSelector: "[data-todo-toolbar]",
  });
  const title = <Trans>待办事项</Trans>;
  const createButton = (
    <Button
      variant={liquid || desktop ? "soft" : "ghost"}
      className={liquid ? "ml-auto" : undefined}
      size={
        liquid ? (desktop ? "default" : "icon") : desktop ? "sm" : "icon-sm"
      }
      aria-label={t`新建待办`}
      title={t`新建待办`}
      disabled={loading || !!loadError || saving}
      onClick={() => edit(null)}
    >
      <Plus data-icon={desktop ? "inline-start" : undefined} />
      {desktop ? (
        <span className="todo-create-label">
          <Trans>新建</Trans>
        </span>
      ) : null}
    </Button>
  );
  const workspace = (
    <main
      ref={liquid ? ref : undefined}
      data-todo-page={liquid ? "" : undefined}
      data-material-paint-region={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className={cn(
        "ui-density-adaptive text-foreground flex h-full min-h-0 flex-col overflow-hidden",
        !liquid && "bg-background",
      )}
    >
      {liquid && !desktop ? (
        <h1 className="sr-only">{title}</h1>
      ) : (
        <ToolPageHeader
          liquidToolbar
          title={title}
          desktopMode={liquid ? "title-only" : "default"}
          trailing={liquid ? undefined : createButton}
        />
      )}

      <div
        data-todo-toolbar={liquid ? "" : undefined}
        data-window-toolbar={liquid ? "" : undefined}
        data-search-toolbar={liquid ? "" : undefined}
        data-liquid-toolbar=""
        data-tauri-drag-region={liquid ? "deep" : undefined}
        className={
          liquid
            ? "relative z-10 flex shrink-0 flex-wrap items-center px-(--liquid-page-gutter)"
            : "border-border/80 flex shrink-0 flex-col gap-2 border-b px-3 pt-1 pb-2 lg:flex-row lg:items-center lg:px-4 lg:py-0"
        }
      >
        {liquid && !desktop ? (
          <Button asChild variant="outline" size="icon">
            <BackLink to="/" aria-label={t`返回首页`} title={t`返回首页`}>
              <ArrowLeft />
            </BackLink>
          </Button>
        ) : null}
        <Tabs
          value={view}
          onValueChange={(value) => setView(value as TodoView)}
          className={
            liquid ? "todo-tabs min-w-0 gap-0" : "max-w-full min-w-0 gap-0"
          }
        >
          <TabsList
            variant={liquid ? "default" : "line"}
            size={liquid ? "md" : undefined}
            aria-label={t({
              message: "待办状态",
              comment: "切换进行中、逾期、已完成和已废弃待办的标签栏",
            })}
            className={
              liquid
                ? "shrink-0"
                : "w-full max-w-full [scrollbar-width:none] justify-start overflow-x-auto md:h-10 md:w-auto md:justify-center"
            }
          >
            <TabsTrigger value="active" className="gap-1.5 px-2.5 text-xs">
              <Trans>进行中</Trans>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {itemsByView.active.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="overdue" className="gap-1.5 px-2.5 text-xs">
              <Trans>已逾期</Trans>
              <span
                className={cn(
                  "font-mono text-[11px] tabular-nums",
                  itemsByView.overdue.length > 0
                    ? "text-destructive font-medium"
                    : "text-muted-foreground",
                )}
              >
                {itemsByView.overdue.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="completed" className="gap-1.5 px-2.5 text-xs">
              <Trans>已完成</Trans>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {itemsByView.completed.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="abandoned" className="gap-1.5 px-2.5 text-xs">
              <Trans>已废弃</Trans>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {itemsByView.abandoned.length}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <TodoFilters
          liquid={liquid}
          query={query}
          onQueryChange={setQuery}
          priority={priority}
          onPriorityChange={setPriority}
          priorities={priorities}
          category={category}
          onCategoryChange={setCategory}
          categories={categories}
          hasFilters={hasFilters}
          onClearFilters={clearFilters}
        />
        {liquid ? createButton : null}
        {liquid && !desktop ? <ActivityEntry variant="header" /> : null}
      </div>

      {/* 主从工作区：桌面端有数据时展示右侧常驻检视面板；空态单栏居中避免双重空面板。 */}
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1",
          !liquid && "overflow-hidden",
        )}
      >
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            liquid && "todo-master relative isolate",
          )}
        >
          {summaryError ? (
            <div className="shrink-0 px-3 pt-2 md:px-4">
              <InlineErrorBanner
                action={
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={retry}
                    disabled={saving}
                  >
                    <Trans>重试</Trans>
                  </Button>
                }
              >
                {describeError(summaryError, t)}
              </InlineErrorBanner>
            </div>
          ) : null}

          {loadError ? (
            <StateView
              kind="error"
              className="flex-1"
              icon={<TriangleAlert className="size-4" />}
              title={<Trans>读取待办失败</Trans>}
              description={describeError(loadError, t)}
              action={
                <Button variant="soft" size="sm" onClick={retry}>
                  <Trans comment="待办列表读取失败后重新加载">重试</Trans>
                </Button>
              }
            />
          ) : loading ? (
            <StateView
              kind="loading"
              className="flex-1"
              title={<Trans>加载中…</Trans>}
            />
          ) : filteredItems.length === 0 ? (
            <StateView
              kind="empty"
              className="flex-1"
              icon={<ListTodo className="size-4" />}
              title={
                query.trim() ? (
                  <Trans>没有找到相关待办</Trans>
                ) : items.length === 0 ? (
                  <Trans>暂无待办</Trans>
                ) : (
                  <Trans comment="待办在分类、优先级或状态筛选下无结果">
                    当前筛选暂无待办
                  </Trans>
                )
              }
              action={
                hasFilters ? (
                  <Button variant="soft" size="sm" onClick={clearFilters}>
                    <Trans>清除筛选</Trans>
                  </Button>
                ) : items.length === 0 ? (
                  <Button variant="soft" size="sm" onClick={() => edit(null)}>
                    <Plus data-icon="inline-start" />
                    <Trans>新建待办</Trans>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <TodoList
              liquid={liquid}
              topInset={topInset}
              items={filteredItems}
              view={view}
              summaries={summaries}
              pendingIds={pendingIds}
              selectedId={desktop ? (selectedItem?.id ?? null) : null}
              onSelect={desktop ? (item) => setSelectedId(item.id) : undefined}
              onToggle={(item) => void handleToggle(item)}
              onToggleAbandon={(item) => void handleToggleAbandon(item)}
              onEdit={edit}
              onDelete={setDeleting}
            />
          )}
          {liquid && topInset > 0 ? (
            <MaterialScrollEdges namespace="todo-list" />
          ) : null}
        </div>

        {showInspector ? (
          <aside
            aria-label={t`待办详情`}
            className={
              liquid
                ? "todo-inspector flex min-w-0 flex-col"
                : "workbench-pane border-border bg-canvas/50 flex w-[42%] max-w-[30rem] min-w-64 shrink-0 flex-col border-l lg:min-w-84"
            }
          >
            <TodoInspectorPane
              liquid={liquid}
              item={selectedItem}
              pending={!!selectedItem && pendingIds.has(selectedItem.id)}
              onToggle={(item) => void handleToggle(item)}
              onToggleAbandon={(item) => void handleToggleAbandon(item)}
              onEdit={edit}
              onDelete={setDeleting}
            />
          </aside>
        ) : null}
      </div>

      <TodoItemDialog
        liquid={liquid}
        open={dialogOpen}
        item={editing}
        categories={categories}
        onOpenChange={setDialogOpen}
        busy={saving || (!!editing && pendingIds.has(editing.id))}
        onSubmit={handleSubmit}
      />

      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>删除待办？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>删除后无法恢复。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? (
            <InlineErrorBanner>
              {describeError(deleteError, t)}
            </InlineErrorBanner>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={!!deleting && pendingIds.has(deleting.id)}
            >
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <Button
              disabled={!!deleting && pendingIds.has(deleting.id)}
              variant={liquid ? "default" : "destructive"}
              onClick={() => void handleDelete()}
            >
              <Trans>删除</Trans>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );

  if (!desktopPlatform) return workspace;
  return (
    <MaterialPaintBoundary
      generation="todo"
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-todo-page]"
    >
      {workspace}
    </MaterialPaintBoundary>
  );
}

export default withLiquidPage(TodoTool);
