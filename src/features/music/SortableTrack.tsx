import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function SortableTrack({
  id,
  enabled,
  children,
}: {
  id: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !enabled });
  const reduced = prefersReducedMotion();

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: reduced ? undefined : transition,
      }}
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5",
        isDragging &&
          "bg-elevated ring-border relative z-20 rounded-md shadow-sm ring-1",
      )}
    >
      {enabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn(
            "text-muted-foreground shrink-0 cursor-grab touch-none transition-opacity active:cursor-grabbing motion-reduce:transition-none",
            isDragging
              ? "opacity-100"
              : "opacity-100 md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 pointer-coarse:opacity-100",
          )}
          aria-label={t({
            message: "拖动排序",
            comment: "拖动歌曲调整播放顺序，也支持键盘空格和方向键",
          })}
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden />
        </Button>
      ) : null}
      {children}
    </div>
  );
}
