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
        "group/vault-row relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors",
        selected
          ? "bg-accent text-foreground"
          : "hover:bg-accent/60 text-foreground",
      )}
    >
      {selected ? (
        <span
          aria-hidden
          className="bg-primary absolute top-2 bottom-2 left-0 w-0.5 rounded-full"
        />
      ) : null}
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left outline-none"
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
          size="icon-xs"
          className="touch-none"
          {...attributes}
          {...listeners}
          aria-label={t`拖动排序`}
        >
          <GripVertical />
        </Button>
      ) : entry.password ? (
        <div className="opacity-0 transition-opacity group-focus-within/vault-row:opacity-100 group-hover/vault-row:opacity-100 motion-reduce:transition-none">
          <CopyButton
            variant="ghost"
            size="icon-xs"
            value={entry.password}
            label={t`复制密码`}
            onError={(error) => toast.error(describeError(error))}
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
        <div className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2">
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
