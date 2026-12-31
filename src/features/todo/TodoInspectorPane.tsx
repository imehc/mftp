import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { CheckCircle2, Circle, ListTodo, Pencil } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { describeError } from "~/lib/errors";
import type { TodoItem } from "~/types";

import TodoNoteContent from "./notes/TodoNoteContent";
import { todoDetailsQuery } from "./queries";
import TodoRowActionsDesktop from "./TodoRowActions.desktop";
import TodoTimestamps from "./TodoTimestamps";

/**
 * 桌面端待办右侧常驻检视面板：
 * 选中左侧任意待办即刻展示完整标题、元数据与富文本/图片备注，
 * 无需每次弹出遮罩窗口即可阅读、切换完成态或进入编辑。
 */
export default function TodoInspectorPane({
  liquid,
  item,
  pending,
  onToggle,
  onToggleAbandon,
  onEdit,
  onDelete,
}: {
  liquid: boolean;
  item: TodoItem | null;
  pending: boolean;
  onToggle: (item: TodoItem) => void;
  onToggleAbandon: (item: TodoItem) => void;
  onEdit: (item: TodoItem) => void;
  onDelete: (item: TodoItem) => void;
}) {
  const { t } = useLingui();
  const { ref } = useMaterialScroll(liquid, {
    namespace: "todo-detail",
    shellSelector: "[data-todo-detail]",
    scrollerSelector: "[data-todo-content]",
    topSelector: "[data-todo-actions]",
  });
  const query = useQuery(todoDetailsQuery(item?.id, item?.updatedAt));
  const details = query.data ?? null;
  const error = query.error;

  if (!item) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <StateView
          kind="empty"
          icon={<ListTodo className="size-4" />}
          title={<Trans>选择待办查看详情</Trans>}
          description={<Trans>点击左侧任意任务查看备注与图片</Trans>}
        />
      </div>
    );
  }

  const priorityLabel =
    item.priority === "high"
      ? t`高优先级`
      : item.priority === "medium"
        ? t`中优先级`
        : t`低优先级`;

  return (
    <div
      key={item.id}
      ref={liquid ? ref : undefined}
      data-todo-detail={liquid ? "" : undefined}
      className="motion-safe:animate-in fade-in-0 flex min-h-0 flex-1 flex-col overflow-hidden duration-150 ease-(--ease-ui-out) motion-reduce:animate-none"
    >
      <div
        data-todo-actions={liquid ? "" : undefined}
        className={
          liquid
            ? "relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-3"
            : "border-border/80 flex min-h-11 shrink-0 items-center justify-between gap-2 border-b px-4 py-1"
        }
      >
        <Button
          variant={item.completed ? "outline" : "soft"}
          size={liquid ? "default" : "sm"}
          disabled={pending || item.abandoned}
          onClick={() => onToggle(item)}
        >
          {item.completed ? (
            <CheckCircle2 data-icon="inline-start" />
          ) : (
            <Circle data-icon="inline-start" />
          )}
          {item.completed ? <Trans>已完成</Trans> : <Trans>标记完成</Trans>}
        </Button>
        <TodoRowActionsDesktop
          inspector
          liquid={liquid}
          disabled={pending}
          abandoned={item.abandoned ?? false}
          onEdit={() => onEdit(item)}
          onToggleAbandon={() => onToggleAbandon(item)}
          onDelete={() => onDelete(item)}
        />
      </div>
      {liquid ? <MaterialScrollEdges namespace="todo-detail" /> : null}
      <div
        data-todo-content={liquid ? "" : undefined}
        className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
      >
        <div className="flex flex-col gap-2">
          <h2
            className={cn(
              "text-[15px] leading-snug font-semibold wrap-break-word",
              liquid && "text-lg",
              (item.completed || item.abandoned) &&
                "text-muted-foreground line-through",
            )}
          >
            {item.title}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {item.priority ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium",
                  item.priority === "high"
                    ? "bg-destructive/10 text-destructive"
                    : item.priority === "medium"
                      ? "bg-warning/12 text-warning"
                      : "bg-muted text-muted-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full",
                    item.priority === "high"
                      ? "bg-destructive"
                      : item.priority === "medium"
                        ? "bg-warning"
                        : "bg-muted-foreground/60",
                  )}
                />
                {priorityLabel}
              </span>
            ) : null}
            {item.category ? (
              <span className="bg-muted/80 text-muted-foreground rounded-md px-2 py-0.5 text-xs">
                # {item.category}
              </span>
            ) : null}
            {item.abandoned ? (
              <span className="bg-muted/80 text-muted-foreground rounded-md px-2 py-0.5 text-xs">
                <Trans>已废弃</Trans>
              </span>
            ) : null}
          </div>
          <TodoTimestamps item={item} details />
        </div>

        <div className="border-border/70 border-t pt-3">
          {error ? (
            <InlineErrorBanner
              action={
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void query.refetch({ cancelRefetch: false })}
                >
                  <Trans>重试</Trans>
                </Button>
              }
            >
              {describeError(error, t)}
            </InlineErrorBanner>
          ) : !details ? (
            <div
              className="text-muted-foreground flex items-center gap-2 py-4 text-xs"
              role="status"
            >
              <Spinner className="size-3.5" />
              <Trans>加载中…</Trans>
            </div>
          ) : details.document.blocks.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-2">
              <span className="text-muted-foreground text-xs">
                <Trans>暂无备注</Trans>
              </span>
              <Button
                variant={liquid ? "outline" : "ghost"}
                size={liquid ? "sm" : "xs"}
                disabled={pending}
                onClick={() => onEdit(item)}
              >
                <Pencil data-icon="inline-start" />
                <Trans>添加备注</Trans>
              </Button>
            </div>
          ) : (
            <TodoNoteContent document={details.document} itemId={item.id} />
          )}
        </div>
      </div>
    </div>
  );
}
