import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { useSettingsStore } from "~/store/settings";

export default function SortableHostRow({
  id,
  active = false,
  children,
}: {
  id: string;
  active?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <li
      data-ssh-host-item=""
      data-active={active || undefined}
      data-dragging={isDragging || undefined}
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative",
        isDragging && "z-10",
        isDragging && !liquid && "opacity-80",
      )}
    >
      {liquid && (active || isDragging) ? (
        <MaterialLayer variant="selection" />
      ) : null}
      <button
        data-ssh-host-drag=""
        type="button"
        className="text-muted-foreground hover:bg-sidebar-accent focus-visible:ring-ring absolute top-1/2 left-0 z-10 flex h-7 w-5 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-md outline-none focus-visible:ring-2 active:cursor-grabbing pointer-coarse:h-10 pointer-coarse:w-9"
        aria-label={t`拖动排序`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-3.5" />
      </button>
      <div data-ssh-host-content="" className="pl-5 pointer-coarse:pl-9">
        {children}
      </div>
    </li>
  );
}
