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
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { describeError } from "~/lib/errors";
import type { VaultEntry } from "~/types";

function entryInitial(title: string): string {
  const trimmed = title.trim();
  return trimmed ? trimmed[0].toUpperCase() : "?";
}

function VaultMasterRow({
  entry,
  selected,
  liquid,
  showHandles,
  sortable,
  onSelect,
}: {
  entry: VaultEntry;
  selected: boolean;
  liquid: boolean;
  showHandles: boolean;
  sortable: boolean;
  onSelect: () => void;
}) {
  const { t } = useLingui();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id, disabled: !sortable });

  // 等待保存时只禁用拖动监听，保留手柄、键盘焦点和行内文字的位置。
  const dragHandle = showHandles ? (
    <Button
      ref={setActivatorNodeRef}
      data-vault-drag={liquid ? "" : undefined}
      type="button"
      variant="ghost"
      size="icon-sm"
      className="cursor-grab touch-none active:cursor-grabbing aria-disabled:cursor-wait"
      {...attributes}
      {...listeners}
      aria-label={t`拖动排序`}
    >
      <GripVertical className={liquid ? "size-3.5" : undefined} />
    </Button>
  ) : null;
  const copyButton = (
    <ActionGroupItem asChild size="icon-sm">
      <CopyButton
        variant="ghost"
        size="icon-sm"
        value={entry.password ?? ""}
        label={t`复制密码`}
        onError={(error) => toast.error(describeError(error, t))}
      />
    </ActionGroupItem>
  );

  return (
    <div
      data-vault-row={liquid ? "" : undefined}
      data-active={(liquid && selected) || undefined}
      data-dragging={(liquid && isDragging) || undefined}
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 1 : undefined,
      }}
      className={cn(
        "group/vault-row border-border/55 relative flex items-center gap-2.5 border-b px-3 py-2.5 transition-colors motion-reduce:transition-none",
        liquid
          ? "text-foreground isolate shrink-0 rounded-[0.875rem] border-0 px-1.5"
          : selected
            ? "bg-accent/70 text-foreground"
            : "hover:bg-accent/45 text-foreground",
      )}
    >
      {liquid && (selected || isDragging) ? (
        // 选中层仅作表面，避免上游将行内复制按钮融合进整行玻璃。
        <MaterialLayer variant="selection" interactive={false} />
      ) : selected ? (
        <span
          aria-hidden
          className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
        />
      ) : null}
      {liquid && dragHandle}
      <button
        type="button"
        aria-pressed={liquid ? selected : undefined}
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
        <span
          data-vault-label={liquid ? "" : undefined}
          className="min-w-0 flex-1"
        >
          <span
            className={cn(
              "block truncate font-medium",
              liquid
                ? "text-(length:--liquid-control-font-size-sm)"
                : "text-[13px]",
            )}
          >
            {entry.title}
          </span>
          <span className="text-muted-foreground block truncate text-xs">
            {entry.username || entry.url || entry.category || "—"}
          </span>
        </span>
      </button>
      {!liquid && dragHandle}
      {!showHandles && entry.password ? (
        <div
          data-vault-copy={liquid ? "" : undefined}
          className={cn(
            "motion-reduce:transition-none",
            liquid
              ? "shrink-0 transition-opacity"
              : "bg-background/95 ring-border/70 md:pointer-events-none md:absolute md:top-1/2 md:right-2.5 md:z-10 md:-translate-y-1/2 md:rounded-md md:p-0.5 md:opacity-0 md:shadow-xs md:ring-1 md:backdrop-blur-xs md:transition-opacity md:group-focus-within/vault-row:pointer-events-auto md:group-focus-within/vault-row:opacity-100 md:group-hover/vault-row:pointer-events-auto md:group-hover/vault-row:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none pointer-coarse:ring-0",
          )}
        >
          {liquid ? (
            <ActionGroup aria-label={t`复制密码`}>{copyButton}</ActionGroup>
          ) : (
            copyButton
          )}
        </div>
      ) : null}
    </div>
  );
}

/** 密码本左栏高密度列表：支持选中切换、悬停一键复制密码与拖拽排序。 */
export default function VaultMasterList({
  entries,
  selectedId,
  liquid,
  showHandles,
  sortable,
  onSelect,
  onReorder,
}: {
  entries: VaultEntry[];
  selectedId: string | null;
  liquid: boolean;
  showHandles: boolean;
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
        <div
          className={
            liquid
              ? "relative isolate flex min-h-0 flex-1 flex-col"
              : "contents"
          }
        >
          <div
            data-vault-list={liquid ? "" : undefined}
            className="app-scroll-safe-end flex min-h-0 flex-1 flex-col overflow-y-auto"
          >
            {entries.map((entry) => (
              <VaultMasterRow
                key={entry.id}
                entry={entry}
                selected={entry.id === selectedId}
                liquid={liquid}
                showHandles={showHandles}
                sortable={sortable}
                onSelect={() => onSelect(entry.id)}
              />
            ))}
          </div>
          {liquid ? <MaterialScrollEdges namespace="vault-list" /> : null}
        </div>
      </SortableContext>
    </DndContext>
  );
}
