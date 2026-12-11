import { Trans, useLingui } from "@lingui/react/macro";
import { ListTodo, Plus, Search } from "lucide-react";
import { useState } from "react";

import AppPageLayout from "~/components/AppPageLayout";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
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
import { CaptureLine, StateView } from "~/components/workbench";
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
  const desktopActions = useDesktopLayout();
  const [quickTitle, setQuickTitle] = useState("");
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

  return (
    <AppPageLayout
      title={<Trans>待办事项</Trans>}
      adaptiveDensity
      scroll="content"
      bottomInset={
        !loading && !loadError && filteredItems.length > 0 ? "scroll" : "page"
      }
      contentDensity="compact"
      actions={
        <Button
          variant={desktopActions ? "soft" : "ghost"}
          size={desktopActions ? "sm" : "icon-sm"}
          aria-label={t`新建待办`}
          title={t`新建待办`}
          disabled={loading || !!loadError || saving}
          onClick={() => edit(null)}
        >
          <Plus data-icon={desktopActions ? "inline-start" : undefined} />
          {desktopActions ? <Trans>新建</Trans> : null}
        </Button>
      }
    >
      {/* 紧凑统一工具带：视图切换、搜索与筛选共用同一高度与轻描边语言。 */}
      <div className="flex shrink-0 flex-col gap-2 md:flex-row md:items-center">
        <Tabs
          value={view}
          onValueChange={(value) => setView(value as TodoView)}
          className="max-w-full min-w-0 gap-0"
        >
          <TabsList
            density="adaptive"
            aria-label={t({
              message: "待办状态",
              comment: "切换进行中、逾期、已完成和已废弃待办的标签栏",
            })}
            className="w-full md:w-auto"
          >
            <TabsTrigger value="active" className="gap-1.5 text-xs">
              <Trans>进行中</Trans>
              <span className="text-muted-foreground tabular-nums">
                {itemsByView.active.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="overdue" className="gap-1.5 text-xs">
              <Trans>已逾期</Trans>
              <span className="text-muted-foreground tabular-nums">
                {itemsByView.overdue.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="completed" className="gap-1.5 text-xs">
              <Trans>已完成</Trans>
              <span className="text-muted-foreground tabular-nums">
                {itemsByView.completed.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="abandoned" className="gap-1.5 text-xs">
              <Trans>已废弃</Trans>
              <span className="text-muted-foreground tabular-nums">
                {itemsByView.abandoned.length}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 md:justify-end">
          <div className="relative min-w-0 flex-1 md:max-w-52">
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
              className="bg-muted/35 focus-visible:bg-background h-8 pl-8 text-xs"
            />
          </div>
          <Select
            value={priority}
            onValueChange={(value) => setPriority(value as TodoPriorityFilter)}
          >
            <SelectTrigger
              density="adaptive"
              className="bg-muted/35 w-24 shrink-0 text-xs"
              aria-label={t({
                message: "优先级",
                comment: "按优先级筛选待办列表",
              })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="ui-density-adaptive">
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
              density="adaptive"
              className="bg-muted/35 w-28 shrink-0 text-xs"
              aria-label={t`分类`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="ui-density-adaptive">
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
        </div>
      </div>

      {/* 统一轻描边速记框：与上方控件视觉统一，回车直建，支持 #分类 与 !高/!中/!低。 */}
      {!loading && !loadError ? (
        <CaptureLine
          value={quickTitle}
          disabled={saving}
          onChange={(event) => setQuickTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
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
          className="shrink-0"
        />
      ) : null}

      {summaryError ? (
        <Alert variant="destructive">
          <AlertDescription>{describeError(summaryError, t)}</AlertDescription>
          <Button variant="outline" onClick={retry} disabled={saving}>
            <Trans>重试</Trans>
          </Button>
        </Alert>
      ) : null}
      {loadError ? (
        <Alert variant="destructive">
          <AlertTitle>
            <Trans>读取待办失败</Trans>
          </AlertTitle>
          <AlertDescription>{describeError(loadError, t)}</AlertDescription>
          <Button
            fullWidth
            variant="outline"
            onClick={retry}
            className="mt-2 justify-self-start"
          >
            <Trans comment="待办列表读取失败后重新加载">重试</Trans>
          </Button>
        </Alert>
      ) : loading ? (
        <StateView kind="loading" title={<Trans>正在读取待办</Trans>} />
      ) : filteredItems.length === 0 ? (
        <StateView
          kind="empty"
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
          description={
            hasFilters ? (
              <Trans>试试其他关键词或清除筛选</Trans>
            ) : items.length === 0 ? (
              <Trans>在上方直接输入并按回车即可快速记录</Trans>
            ) : undefined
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
          onToggle={(item) => void handleToggle(item)}
          onToggleAbandon={(item) => void handleToggleAbandon(item)}
          onEdit={edit}
          onDelete={setDeleting}
        />
      )}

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
            <Alert variant="destructive">
              <AlertDescription>
                {describeError(deleteError, t)}
              </AlertDescription>
            </Alert>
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
    </AppPageLayout>
  );
}
