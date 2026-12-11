import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ImageOff } from "lucide-react";

import type { TodoNoteSummary } from "~/bindings";
import { Checkbox } from "~/components/ui/checkbox";
import { Spinner } from "~/components/ui/spinner";
import { describeError } from "~/lib/errors";
import type { TodoItem } from "~/types";

import { useNoteImage } from "./notes/use-note-image";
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

export default function TodoRow({
  item,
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
  item: TodoItem;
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
  const Actions = compactActions ? TodoRowActionsMobile : TodoRowActionsDesktop;
  const priorityLabel =
    item.priority === "high"
      ? t`高`
      : item.priority === "medium"
        ? t`中`
        : t`低`;

  return (
    <div
      className={cn(
        "group/row border-border/60 relative grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 border-b px-3 py-2 transition-colors md:px-4",
        selected ? "bg-accent-soft/65" : "hover:bg-accent/55",
      )}
      onClick={(event) => {
        const target = event.target;
        if (
          !(target instanceof Element) ||
          !event.currentTarget.contains(target) ||
          target.closest('button, input, label, a, [role="checkbox"]') ||
          !window.getSelection()?.isCollapsed
        )
          return;
        onViewDetails(item);
      }}
    >
      {selected ? (
        <span
          aria-hidden
          className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
        />
      ) : null}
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
                  "block min-w-0 text-sm font-medium wrap-break-word",
                  compactActions && "line-clamp-2",
                  (item.completed || item.abandoned) &&
                    "text-muted-foreground line-through",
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

      <Actions
        disabled={pending}
        abandoned={item.abandoned ?? false}
        onEdit={() => onEdit(item)}
        onDelete={() => onDelete(item)}
        onToggleAbandon={() => onToggleAbandon(item)}
      />
    </div>
  );
}
