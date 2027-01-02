import { Trans, useLingui } from "@lingui/react/macro";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CalendarDays } from "lucide-react";
import { useState } from "react";

import type { TodoNoteSummary } from "~/bindings";
import { useVirtualScrollMargin } from "~/components/workbench/use-virtual-scroll-margin";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { TodoItem } from "~/types";

import { buildTodoListRows, formatTodoDate, type TodoView } from "./todo-utils";
import TodoDetailsDialog from "./TodoDetailsDialog";
import TodoRow from "./TodoRow";

interface TodoListProps {
  liquid: boolean;
  topInset: number;
  items: TodoItem[];
  view: TodoView;
  summaries: TodoNoteSummary[];
  pendingIds: Set<string>;
  selectedId?: string | null;
  onSelect?: (item: TodoItem) => void;
  onToggle: (item: TodoItem) => void;
  onToggleAbandon: (item: TodoItem) => void;
  onEdit: (item: TodoItem) => void;
  onDelete: (item: TodoItem) => void;
}

export default function TodoList({
  liquid,
  topInset,
  items,
  view,
  summaries,
  pendingIds,
  selectedId = null,
  onSelect,
  onToggle,
  onToggleAbandon,
  onEdit,
  onDelete,
}: TodoListProps) {
  const { i18n } = useLingui();
  const desktopActions = useDesktopLayout();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const { ref: contentRef, margin } = useVirtualScrollMargin(
    scroller,
    liquid,
    topInset,
  );
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const detailsItem = items.find((item) => item.id === detailsId) ?? null;
  const rows = buildTodoListRows(items, view);
  const summaryById = new Map(
    summaries.map((summary) => [summary.itemId, summary]),
  );
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller,
    scrollMargin: margin,
    scrollPaddingStart: topInset,
    getItemKey: (index) => rows[index]?.key ?? index,
    estimateSize: (index) =>
      rows[index]?.kind === "header"
        ? liquid
          ? 36
          : 30
        : desktopActions
          ? liquid
            ? 48
            : 40
          : 64,
    overscan: 8,
  });
  useVirtualizerFontSize(virtualizer);

  // 按稳定 key 保留已测行高；尺寸变化交给 measureElement 的观察器。
  // 数据更新时清空缓存会让未变尺寸的旧行退回估算值，产生重叠。

  return (
    <>
      <div
        ref={setScroller}
        data-todo-list={liquid ? "" : undefined}
        className="app-scroll-safe-end min-h-0 flex-1 overflow-auto"
      >
        <div
          ref={liquid ? contentRef : undefined}
          className="relative w-full"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = rows[virtualRow.index];
            if (!row) return null;
            return (
              <div
                key={row.key}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
                className="absolute top-0 left-0 w-full"
                style={{
                  transform: `translateY(${virtualRow.start - margin}px)`,
                }}
              >
                {row.kind === "header" ? (
                  <div
                    className={
                      liquid
                        ? "text-muted-foreground flex h-9 items-center gap-1.5 px-3 text-xs font-medium"
                        : "border-border/60 bg-canvas/55 text-muted-foreground flex h-7.5 items-center gap-1.5 border-b px-3 text-[11px] font-medium md:px-4"
                    }
                  >
                    <CalendarDays className="size-3 opacity-75" />
                    <span>
                      {row.date ? (
                        formatTodoDate(row.date, i18n.locale)
                      ) : view === "completed" ? (
                        <Trans comment="已完成待办缺少完成时间时单独成组">
                          未记录完成时间
                        </Trans>
                      ) : view === "abandoned" ? (
                        <Trans comment="已废弃待办缺少废弃时间时单独成组">
                          未记录废弃时间
                        </Trans>
                      ) : (
                        <Trans>未安排</Trans>
                      )}
                    </span>
                    <span className="text-muted-foreground/70 tabular-nums">
                      · {row.count}
                    </span>
                  </div>
                ) : (
                  <TodoRow
                    liquid={liquid}
                    item={row.item}
                    view={view}
                    summary={summaryById.get(row.item.id)}
                    selected={row.item.id === selectedId}
                    compactActions={!desktopActions}
                    pending={pendingIds.has(row.item.id)}
                    onToggle={onToggle}
                    onToggleAbandon={onToggleAbandon}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onViewDetails={(item) => {
                      if (onSelect) onSelect(item);
                      else setDetailsId(item.id);
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {!onSelect ? (
        <TodoDetailsDialog
          item={detailsItem}
          pending={!!detailsItem && pendingIds.has(detailsItem.id)}
          onClose={() => setDetailsId(null)}
          onToggle={onToggle}
          onEdit={(target) => {
            setDetailsId(null);
            onEdit(target);
          }}
          onDelete={(target) => {
            setDetailsId(null);
            onDelete(target);
          }}
        />
      ) : null}
    </>
  );
}
