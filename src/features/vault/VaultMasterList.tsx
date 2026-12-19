import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { GripVertical } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import { describeError } from "~/lib/errors";
import type { VaultEntry } from "~/types";

function entryInitial(title: string): string {
  const trimmed = title.trim();
  return trimmed ? trimmed[0].toUpperCase() : "?";
}

function VaultMasterRow({
  entry,
  selected,
  sortable,
  onSelect,
}: {
  entry: VaultEntry;
  selected: boolean;
  sortable: boolean;
  onSelect: () => void;
}) {
  const { t } = useLingui();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id, disabled: !sortable });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 1 : undefined,
      }}
      className={cn(
        "group/vault-row border-border/55 relative flex items-center gap-2.5 border-b px-3 py-2.5 transition-colors motion-reduce:transition-none",
        selected
          ? "bg-accent/70 text-foreground"
          : "hover:bg-accent/45 text-foreground",
      )}
    >
      {selected ? (
        <span
          aria-hidden
          className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
        />
      ) : null}
      <button
        type="button"
        onClick={onSelect}
        className="focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2"
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold",
            selected
              ? "bg-accent-soft text-primary"
              : "bg-muted text-muted-foreground",
          )}
        >
          {entryInitial(entry.title)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">
            {entry.title}
          </span>
          <span className="text-muted-foreground block truncate text-xs">
            {entry.username || entry.url || entry.category || "—"}
          </span>
        </span>
      </button>
      {sortable ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="cursor-grab touch-none active:cursor-grabbing"
          {...attributes}
          {...listeners}
          aria-label={t`拖动排序`}
        >
          <GripVertical />
        </Button>
      ) : entry.password ? (
        /* 桌面零占位悬停浮层胶囊，触控端直接内联可见，避免遮挡与不可发现。 */
        <div className="bg-background/95 ring-border/70 motion-reduce:transition-none md:pointer-events-none md:absolute md:top-1/2 md:right-2.5 md:z-10 md:-translate-y-1/2 md:rounded-md md:p-0.5 md:opacity-0 md:shadow-xs md:ring-1 md:backdrop-blur-xs md:transition-opacity md:group-focus-within/vault-row:pointer-events-auto md:group-focus-within/vault-row:opacity-100 md:group-hover/vault-row:pointer-events-auto md:group-hover/vault-row:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none pointer-coarse:ring-0">
          <CopyButton
            variant="ghost"
            size="icon-sm"
            value={entry.password}
            label={t`复制密码`}
            onError={(error) => toast.error(describeError(error, t))}
          />
        </div>
      ) : null}
    </div>
  );
}

/** 密码本左栏高密度列表：支持选中切换、悬停一键复制密码与拖拽排序。 */
export default function VaultMasterList({
  entries,
  selectedId,
  sortable,
  onSelect,
  onReorder,
}: {
  entries: VaultEntry[];
  selectedId: string | null;
  sortable: boolean;
  onSelect: (id: string) => void;
  onReorder: (activeId: string, overId: string) => Promise<void>;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    void onReorder(String(event.active.id), String(event.over.id));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={entries.map((entry) => entry.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="app-scroll-safe-end flex min-h-0 flex-1 flex-col overflow-y-auto">
          {entries.map((entry) => (
            <VaultMasterRow
              key={entry.id}
              entry={entry}
              selected={entry.id === selectedId}
              sortable={sortable}
              onSelect={() => onSelect(entry.id)}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
