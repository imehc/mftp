import { cn } from "cn";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { MouseEventHandler, TouchEventHandler } from "react";

import type {
  SortKey,
  SortState,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";

/** SFTP 文件表头可排序、可拖拽列宽单元格（无多余网格竖线，仅拖拽时高亮手柄）。 */
export default function SftpHeaderCell({
  hidden,
  label,
  sortKey,
  sort,
  alignEnd = false,
  canResize,
  isResizing,
  onResizeStart,
  onResizeMouseDown,
  onResizeTouchStart,
  onSort,
}: {
  hidden?: boolean;
  label: string;
  sortKey?: SortKey;
  sort: SortState;
  alignEnd?: boolean;
  canResize: boolean;
  isResizing: boolean;
  onResizeStart: () => void;
  onResizeMouseDown: MouseEventHandler<HTMLDivElement>;
  onResizeTouchStart: TouchEventHandler<HTMLDivElement>;
  onSort: (key: SortKey) => void;
}) {
  if (hidden) return <span aria-hidden />;
  const active = sortKey != null && sort.key === sortKey;
  const Icon = sort.direction === "asc" ? ChevronUp : ChevronDown;
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        className={cn(
          "hover:text-foreground flex h-8 w-full min-w-0 cursor-pointer items-center gap-1 px-2 text-left transition-colors disabled:pointer-events-none",
          alignEnd && "justify-end text-right",
          active && "text-foreground",
        )}
        aria-sort={
          active
            ? sort.direction === "asc"
              ? "ascending"
              : "descending"
            : "none"
        }
        disabled={!sortKey}
        onClick={() => sortKey && onSort(sortKey)}
      >
        <span className="truncate">{label}</span>
        {active ? <Icon className="size-3 shrink-0" /> : null}
      </button>
      {canResize ? (
        <div
          role="separator"
          aria-orientation="vertical"
          className={cn(
            "absolute top-0 right-0 h-full w-2 cursor-col-resize touch-none select-none",
            "after:absolute after:top-1.5 after:right-0 after:h-5 after:w-px after:bg-transparent after:transition-colors",
            "hover:after:bg-border",
            isResizing && "after:bg-primary",
          )}
          onMouseDown={(event) => {
            onResizeStart();
            onResizeMouseDown(event);
          }}
          onTouchStart={(event) => {
            onResizeStart();
            onResizeTouchStart(event);
          }}
        />
      ) : null}
    </div>
  );
}
