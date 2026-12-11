import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLingui } from "@lingui/react/macro";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";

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
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : undefined,
      }}
      className="flex w-full items-center gap-2"
    >
      {enabled ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground cursor-grab touch-none active:cursor-grabbing"
          aria-label={t({
            message: "拖动排序",
            comment: "拖动歌曲调整播放顺序，也支持键盘空格和方向键",
          })}
          {...attributes}
          {...listeners}
        >
          <GripVertical />
        </Button>
      ) : null}
      {children}
    </div>
  );
}
