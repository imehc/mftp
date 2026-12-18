import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ListTodo, Plus, Search, TriangleAlert, X } from "lucide-react";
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
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  CaptureLine,
  InlineErrorBanner,
  StateView,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { useTodo } from "./hooks/use-todo";
import { TodoNoteImages } from "./notes/use-note-image";
import {
  ALL_TODO_CATEGORIES,
  ALL_TODO_PRIORITIES,
  type TodoPriorityFilter,
  type TodoView,
} from "./todo-utils";
import TodoInspectorPane from "./TodoInspectorPane";
import TodoItemDialog from "./TodoItemDialog";
import TodoList from "./TodoList";

export default function TodoTool() {
  return (
    <TodoNoteImages>
      <TodoWorkspace />
    </TodoNoteImages>
  );
}

function TodoWorkspace() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [quickTitle, setQuickTitle] = useState("");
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
    handleQuickCreate,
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

  async function submitQuickCapture() {
    if (!quickTitle.trim() || saving) return;
    const ok = await handleQuickCreate(quickTitle);
    if (ok) setQuickTitle("");
  }

  const showInspector =
    desktop && !loading && !loadError && filteredItems.length > 0;

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>待办事项</Trans>}
        trailing={
          <Button
            variant={desktop ? "soft" : "ghost"}
            size={desktop ? "sm" : "icon-sm"}
            aria-label={t`新建待办`}
            title={t`新建待办`}
            disabled={loading || !!loadError || saving}
            onClick={() => edit(null)}
          >
            <Plus data-icon={desktop ? "inline-start" : undefined} />
            {desktop ? <Trans>新建</Trans> : null}
          </Button>
        }
      />

      {/* 极细底线页签 + 紧凑同高（h-8）筛选带 */}
      <div className="border-border/80 flex shrink-0 flex-col gap-2 border-b px-3 pt-1 pb-2 lg:flex-row lg:items-center lg:px-4 lg:py-0">
        <Tabs
          value={view}
          onValueChange={(value) => setView(value as TodoView)}
          className="max-w-full min-w-0 gap-0"
        >
          <TabsList
            variant="line"
            aria-label={t({
              message: "待办状态",
              comment: "切换进行中、逾期、已完成和已废弃待办的标签栏",
            })}
            className="w-full max-w-full [scrollbar-width:none] justify-start overflow-x-auto md:h-10 md:w-auto md:justify-center"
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

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 lg:flex-nowrap lg:justify-end lg:py-1.5">
          <div className="relative min-w-36 flex-1 lg:max-w-52">
            <Search
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t`搜索待办`}
              aria-label={t`搜索待办`}
              className="border-border/80 bg-muted/35 h-8 pl-8 text-base md:text-xs"
            />
          </div>
          <Select
            value={priority}
            onValueChange={(value) => setPriority(value as TodoPriorityFilter)}
          >
            <SelectTrigger
              size="sm"
              className="h-8 w-fit min-w-28 shrink-0 text-xs"
              aria-label={t({
                message: "优先级",
                comment: "按优先级筛选待办列表",
              })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={ALL_TODO_PRIORITIES}>
                  <Trans>全部优先级</Trans>
                </SelectItem>
                {priorities.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item === "high" ? (
                      <Trans>高</Trans>
                    ) : item === "medium" ? (
                      <Trans>中</Trans>
                    ) : (
                      <Trans>低</Trans>
                    )}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger
              size="sm"
              className="h-8 w-fit max-w-44 min-w-28 shrink-0 text-xs"
              aria-label={t`分类`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={ALL_TODO_CATEGORIES}>
                  <Trans>全部分类</Trans>
                </SelectItem>
                {categories.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {hasFilters ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`清除筛选`}
              title={t`清除筛选`}
              onClick={clearFilters}
            >
              <X />
            </Button>
          ) : null}
        </div>
      </div>

      {/* 主从工作区：桌面端有数据时展示右侧常驻检视面板；空态单栏居中避免双重空面板。 */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!loading && !loadError ? (
            <div className="border-border/60 shrink-0 border-b px-3 py-2 md:px-4">
              <CaptureLine
                value={quickTitle}
                disabled={saving}
                enterKeyHint="done"
                onChange={(event) => setQuickTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.nativeEvent.isComposing ||
                    event.key === "Process"
                  ) {
                    return;
                  }
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submitQuickCapture();
                  }
                }}
                leading={<Plus className="size-3.5" />}
                placeholder={t`快速添加待办，回车即建（支持 #分类 !高）`}
                aria-label={t`快速添加待办`}
                trailing={
                  quickTitle.trim() ? (
                    <Button
                      variant="soft"
                      size="xs"
                      disabled={saving}
                      onClick={() => void submitQuickCapture()}
                    >
                      <Trans>添加</Trans>
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : null}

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
        </div>

        {showInspector ? (
          <aside
            aria-label={t`待办详情`}
            className="border-border bg-canvas/50 flex w-[42%] max-w-[30rem] min-w-64 shrink-0 flex-col border-l lg:min-w-84"
          >
            <TodoInspectorPane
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
              variant="destructive"
              onClick={() => void handleDelete()}
            >
              <Trans>删除</Trans>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
