import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { FileText, Image as ImageIcon, ImageOff } from "lucide-react";

import type { TodoNoteSummary } from "~/bindings";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { Checkbox } from "~/components/ui/checkbox";
import { Spinner } from "~/components/ui/spinner";
import { describeError } from "~/lib/errors";
import type { TodoItem } from "~/types";

import { useNoteImage } from "./notes/use-note-image";
import { localTimeKey, type TodoView } from "./todo-utils";
import TodoRowActionsDesktop from "./TodoRowActions.desktop";
import TodoRowActionsMobile from "./TodoRowActions.mobile";
import TodoTimestamps from "./TodoTimestamps";

function NoteThumbnail({
  summary,
  onOpen,
}: {
  summary: TodoNoteSummary;
  onOpen: () => void;
}) {
  const { t } = useLingui();
  const { value, error } = useNoteImage(
    summary.firstImage!.id,
    { itemId: summary.itemId, draftId: null },
    true,
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      className="focus-visible:ring-ring bg-muted relative flex size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md outline-none focus-visible:ring-2"
      aria-label={t`查看备注图片`}
      title={error ? describeError(error, t) : t`查看备注图片`}
    >
      {value ? (
        <img
          src={value.url}
          alt={t`备注首图`}
          width={40}
          height={40}
          className="size-full object-cover"
        />
      ) : error ? (
        <ImageOff className="text-muted-foreground size-3.5" aria-hidden />
      ) : (
        <Spinner className="size-3.5" />
      )}
      {summary.imageCount > 1 ? (
        <span className="bg-background/85 text-foreground absolute right-0.5 bottom-0.5 rounded px-1 text-[10px] font-medium tabular-nums">
          {summary.imageCount}
        </span>
      ) : null}
    </button>
  );
}

/** 根据当前视图提取行尾紧凑时刻（日期已由列表分组头呈现，避免重复）。 */
function compactRowTime(item: TodoItem, view: TodoView): string | null {
  if (view === "completed") {
    return item.completedAt != null
      ? localTimeKey(new Date(item.completedAt))
      : null;
  }
  if (view === "abandoned") {
    return item.abandonedAt != null
      ? localTimeKey(new Date(item.abandonedAt))
      : null;
  }
  return item.dueAt != null ? localTimeKey(new Date(item.dueAt)) : null;
}

export default function TodoRow({
  liquid,
  item,
  view,
  summary,
  selected = false,
  pending,
  compactActions,
  onToggle,
  onToggleAbandon,
  onEdit,
  onDelete,
  onViewDetails,
}: {
  liquid: boolean;
  item: TodoItem;
  view: TodoView;
  summary?: TodoNoteSummary;
  selected?: boolean;
  pending: boolean;
  compactActions: boolean;
  onToggle: (item: TodoItem) => void;
  onToggleAbandon: (item: TodoItem) => void;
  onEdit: (item: TodoItem) => void;
  onDelete: (item: TodoItem) => void;
  onViewDetails: (item: TodoItem) => void;
}) {
  const { t } = useLingui();
  const priorityLabel =
    item.priority === "high"
      ? t`高`
      : item.priority === "medium"
        ? t`中`
        : t`低`;
  const priorityTitle =
    item.priority === "high"
      ? t`高优先级`
      : item.priority === "medium"
        ? t`中优先级`
        : t`低优先级`;
  const hasImages = (summary?.imageCount ?? 0) > 0;
  const hasNotes = Boolean(item.notes?.trim());
  const rowTime = compactRowTime(item, view);

  function handleRowClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (
      !(target instanceof Element) ||
      !event.currentTarget.contains(target) ||
      target.closest('button, input, label, a, [role="checkbox"]') ||
      !window.getSelection()?.isCollapsed
    )
      return;
    onViewDetails(item);
  }

  // 桌面端已有右侧常驻检视面板：左栏保持单行高密度扫读，完整备注、图片与多组时间交给右侧详情。
  if (!compactActions) {
    return (
      <div
        data-selection-source={liquid ? "" : undefined}
        className={cn(
          "group/row border-border/60 relative flex h-10 cursor-pointer items-center gap-2.5 border-b px-4 transition-colors pointer-coarse:h-auto pointer-coarse:min-h-11",
          liquid
            ? [
                "isolate h-auto min-h-12 gap-3 border-0 px-3 py-1.5",
                !selected && "hover:bg-surface/25 focus-within:bg-surface/25",
              ]
            : selected
              ? "bg-accent/70"
              : "hover:bg-accent/45",
        )}
        onClick={handleRowClick}
      >
        {liquid && selected ? (
          // 选中背景保持整行，关闭其交互融合，让内部操作组保留独立轮廓。
          <MaterialLayer variant="selection" interactive={false} />
        ) : selected ? (
          <span
            aria-hidden
            className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
          />
        ) : null}

        <label
          data-slot="touch-label"
          className="flex shrink-0 items-center justify-center"
        >
          <Checkbox
            checked={item.completed}
            disabled={pending || item.abandoned}
            onCheckedChange={() => onToggle(item)}
            aria-label={item.completed ? t`标记为未完成` : t`标记为完成`}
          />
        </label>

        {item.priority ? (
          <span
            title={priorityTitle}
            aria-label={priorityTitle}
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              item.priority === "high"
                ? "bg-destructive"
                : item.priority === "medium"
                  ? "bg-warning"
                  : "bg-muted-foreground/45",
            )}
          />
        ) : null}

        <button
          type="button"
          onClick={() => onViewDetails(item)}
          title={item.title}
          aria-pressed={liquid ? selected : undefined}
          className="focus-visible:ring-ring min-w-0 flex-1 cursor-pointer text-left outline-none focus-visible:ring-2"
        >
          <span
            className={cn(
              "block truncate text-sm font-medium transition-[color,opacity] duration-150 motion-reduce:transition-none",
              (item.completed || item.abandoned) &&
                "text-muted-foreground line-through opacity-75",
            )}
          >
            {item.title}
          </span>
        </button>

        {/* 行尾轻量信号区：无内容时不占位；悬停时平滑让位给绝对定位的快捷操作。 */}
        {hasImages || hasNotes || item.category || rowTime ? (
          <div
            data-todo-meta={liquid ? "" : undefined}
            className="flex shrink-0 items-center gap-2 transition-opacity group-focus-within/row:opacity-0 group-hover/row:opacity-0 motion-reduce:transition-none"
          >
            {hasImages ? (
              <span
                className="text-muted-foreground/75 inline-flex items-center gap-0.5 text-[11px] tabular-nums"
                title={t`图片备注`}
                aria-label={t`图片备注`}
              >
                <ImageIcon className="size-3" aria-hidden />
                {summary!.imageCount > 1 ? summary!.imageCount : null}
              </span>
            ) : hasNotes ? (
              <FileText
                className="text-muted-foreground/70 size-3 shrink-0"
                aria-label={t`备注`}
              />
            ) : null}

            {item.category ? (
              <span
                title={item.category}
                className="bg-muted/75 text-muted-foreground max-w-28 truncate rounded px-1.5 py-0.5 text-[11px]"
              >
                {item.category}
              </span>
            ) : null}

            {rowTime ? (
              <span
                className={cn(
                  "font-mono text-[11px] tabular-nums",
                  view === "overdue"
                    ? "text-destructive font-medium"
                    : "text-muted-foreground",
                )}
              >
                {rowTime}
              </span>
            ) : null}
          </div>
        ) : null}

        <TodoRowActionsDesktop
          liquid={liquid}
          disabled={pending}
          abandoned={item.abandoned ?? false}
          onEdit={() => onEdit(item)}
          onDelete={() => onDelete(item)}
          onToggleAbandon={() => onToggleAbandon(item)}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group/row border-border/60 relative grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 border-b px-3 py-2 transition-colors",
        liquid
          ? "hover:bg-surface/25 gap-x-3 rounded-2xl border-none py-3"
          : selected
            ? "bg-accent/70"
            : "hover:bg-accent/45",
      )}
      onClick={handleRowClick}
    >
      <label
        data-slot="touch-label"
        className="flex shrink-0 items-center justify-center self-start pt-0.5"
      >
        <Checkbox
          checked={item.completed}
          disabled={pending || item.abandoned}
          onCheckedChange={() => onToggle(item)}
          aria-label={item.completed ? t`标记为未完成` : t`标记为完成`}
        />
      </label>

      <div className="flex min-w-0 items-start gap-2.5">
        {summary?.firstImage ? (
          <NoteThumbnail summary={summary} onOpen={() => onViewDetails(item)} />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <button
              type="button"
              onClick={() => onViewDetails(item)}
              title={t({
                message: "查看详情",
                comment: "打开待办的完整内容和时间信息",
              })}
              className="focus-visible:ring-ring min-w-0 cursor-pointer text-left outline-none focus-visible:ring-2"
            >
              <span
                className={cn(
                  "line-clamp-2 block min-w-0 text-sm font-medium wrap-break-word transition-[color,opacity] duration-150 motion-reduce:transition-none",
                  (item.completed || item.abandoned) &&
                    "text-muted-foreground line-through opacity-75",
                )}
              >
                {item.title}
              </span>
            </button>
            {item.priority ? (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 text-[11px] font-medium",
                  item.priority === "high"
                    ? "text-destructive"
                    : item.priority === "medium"
                      ? "text-warning"
                      : "text-muted-foreground",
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
              <span
                title={item.category}
                className="bg-muted/75 text-muted-foreground max-w-24 truncate rounded px-1.5 py-0.5 text-[11px]"
              >
                {item.category}
              </span>
            ) : null}
            {item.abandoned ? (
              <span className="bg-muted/75 text-muted-foreground rounded px-1.5 py-0.5 text-[11px]">
                <Trans>已废弃</Trans>
              </span>
            ) : null}
          </div>

          {item.notes ? (
            <p
              className={cn(
                "text-muted-foreground line-clamp-1 cursor-text text-xs leading-4 wrap-break-word whitespace-pre-wrap select-text",
                (item.completed || item.abandoned) && "opacity-70",
              )}
            >
              {item.notes}
            </p>
          ) : summary?.imageCount ? (
            <span className="sr-only">
              <Trans>图片备注</Trans>
            </span>
          ) : null}

          <TodoTimestamps item={item} />
        </div>
      </div>

      <TodoRowActionsMobile
        disabled={pending}
        abandoned={item.abandoned ?? false}
        onEdit={() => onEdit(item)}
        onDelete={() => onDelete(item)}
        onToggleAbandon={() => onToggleAbandon(item)}
      />
    </div>
  );
}
