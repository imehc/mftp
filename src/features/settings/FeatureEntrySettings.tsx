import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Gamepad2, GripVertical, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { CollapsibleMotion } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";
import {
  availableHomeEntries,
  type HomeCategory,
  type HomeEntry,
  orderedHomeEntries,
} from "~/features/home/entries";
import { homeDescriptions } from "~/features/home/home-descriptions";
import {
  controlMusic,
  dismissMiniPlayer,
  isMusicAudible,
  useMusicSession,
} from "~/features/music/session";
import { describeError } from "~/lib/errors";
import { prefersReducedMotion } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import SettingsControl from "./SettingsControl";
import { SettingsGroup } from "./SettingsEntry";

function SortableEntryRow({
  entry,
  disabled = false,
}: {
  entry: HomeEntry;
  disabled?: boolean;
}) {
  const { t } = useLingui();
  const visible = useSettingsStore(
    (state) => state.homeEntryVisibility[entry.id] !== false,
  );
  const setVisible = useSettingsStore((state) => state.setHomeEntryVisible);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id, disabled });
  const Icon = entry.icon;
  const description = homeDescriptions[entry.id];

  return (
    <div
      ref={setNodeRef}
      data-settings-row=""
      data-settings-sortable=""
      data-dragging={isDragging ? "true" : undefined}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: prefersReducedMotion() ? undefined : transition,
        zIndex: isDragging ? 1 : undefined,
      }}
      className={cn(
        "flex min-h-12 items-center gap-3 px-3.5 py-2.5 transition-colors",
        isDragging ? "bg-popover shadow-md" : "bg-transparent",
        !visible && "opacity-60",
      )}
    >
      <button
        type="button"
        disabled={disabled}
        className="text-muted-foreground/60 hover:text-foreground focus-visible:ring-ring -ml-2 flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-md transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 active:cursor-grabbing disabled:pointer-events-none disabled:opacity-40 md:-ml-1 md:size-6 md:rounded"
        {...attributes}
        {...listeners}
        aria-label={t`拖动排序`}
        title={t`拖动排序`}
      >
        <GripVertical aria-hidden className="size-4 md:size-3.5" />
      </button>
      <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{entry.title}</div>
        {description ? (
          <div className="app-description mt-0.5 md:truncate">
            {description}
          </div>
        ) : null}
      </div>
      <Switch
        checked={visible}
        disabled={disabled}
        onCheckedChange={(value) => setVisible(entry.id, value)}
        aria-label={t`显示此功能`}
      />
    </div>
  );
}

function SortableCategoryList({
  category,
  disabled = false,
}: {
  category: HomeCategory;
  disabled?: boolean;
}) {
  const { t } = useLingui();
  const saved = useSettingsStore((state) => state.homeEntryOrder[category]);
  const setOrder = useSettingsStore((state) => state.setHomeEntryOrder);
  const entries = orderedHomeEntries(category, saved, availableHomeEntries);
  const ids: string[] = entries.map((entry) => entry.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        screenReaderInstructions: {
          draggable: t({
            comment: "键盘用户在功能入口拖拽排序时听到的操作说明",
            message:
              "按空格开始排序，用方向键移动，再按空格确认，按 Escape 取消。",
          }),
        },
      }}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const from = ids.indexOf(String(active.id));
        const to = ids.indexOf(String(over.id));
        if (from < 0 || to < 0) return;
        setOrder(category, arrayMove(ids, from, to));
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="divide-border/70 divide-y">
          {entries.map((entry) => (
            <SortableEntryRow
              key={entry.id}
              entry={entry}
              disabled={disabled}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

/**
 * 功能入口管理：
 * 与“通用与外观”保持同一 SettingsGroup + 线性图标 + 紧凑分割线行语言；
 * 消除单条目假分类和重复开关，小游戏采用总开关按需展开。
 */
export default function FeatureEntrySettings() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = useLiquidMaterialEffects();
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const homeEntryVisibility = useSettingsStore(
    (state) => state.homeEntryVisibility,
  );
  const homeEntryOrder = useSettingsStore((state) => state.homeEntryOrder);
  const setCategoryVisible = useSettingsStore(
    (state) => state.setHomeCategoryVisible,
  );
  const setEntryVisible = useSettingsStore(
    (state) => state.setHomeEntryVisible,
  );
  const setOrder = useSettingsStore((state) => state.setHomeEntryOrder);

  const standaloneEntries = availableHomeEntries.filter(
    (entry) => entry.category === "library" || entry.category === "music",
  );
  const gameEntries = availableHomeEntries.filter(
    (entry) => entry.category === "games",
  );
  const hasToolsOrder = (homeEntryOrder.tools?.length ?? 0) > 0;
  const hasGamesOrder = (homeEntryOrder.games?.length ?? 0) > 0;

  const gamesEnabled =
    !hiddenCategories.includes("games") &&
    gameEntries.some((entry) => homeEntryVisibility[entry.id] !== false);

  function toggleStandalone(entry: HomeEntry, next: boolean) {
    setEntryVisible(entry.id, next);
    setCategoryVisible(entry.category, next);
    if (entry.id !== "music" || next) return;
    const status = useMusicSession.getState().snapshot.status;
    if (!isMusicAudible(status)) {
      dismissMiniPlayer();
      return;
    }
    // 隐藏音乐入口时同步暂停播放，避免界面无控制入口却仍在发声；暂停失败则保留兜底播放条。
    void controlMusic({ type: "pause" })
      .then(() => {
        dismissMiniPlayer();
        toast.info(t`已隐藏音乐入口并暂停播放`);
      })
      .catch((error) => {
        toast.error(describeError(error, t));
      });
  }

  function toggleGamesCategory(next: boolean) {
    if (next) {
      for (const entry of gameEntries) {
        setEntryVisible(entry.id, true);
      }
    }
    setCategoryVisible("games", next);
  }

  return (
    <div data-settings-features="" className="flex flex-col gap-5">
      <SettingsGroup
        title={t`工具模块`}
        action={
          <Button
            type="button"
            variant={liquid ? "outline" : "ghost"}
            size="xs"
            className={hasToolsOrder ? undefined : "invisible"}
            disabled={!hasToolsOrder}
            onClick={() => setOrder("tools", [])}
          >
            {desktop ? <RotateCcw data-icon="inline-start" /> : null}
            <Trans>恢复默认</Trans>
          </Button>
        }
      >
        <SortableCategoryList category="tools" />
      </SettingsGroup>

      {standaloneEntries.length > 0 ? (
        <SettingsGroup title={t`内容模块`}>
          {standaloneEntries.map((entry) => {
            const visible =
              !hiddenCategories.includes(entry.category) &&
              homeEntryVisibility[entry.id] !== false;
            return (
              <SettingsControl
                key={entry.id}
                id={`settings-feature-${entry.id}`}
                icon={entry.icon}
                title={entry.title}
                description={homeDescriptions[entry.id]}
                compact
              >
                <Switch
                  id={`settings-feature-${entry.id}`}
                  checked={visible}
                  onCheckedChange={(value) => toggleStandalone(entry, value)}
                />
              </SettingsControl>
            );
          })}
        </SettingsGroup>
      ) : null}

      {gameEntries.length > 0 ? (
        <SettingsGroup
          title={t`小游戏`}
          action={
            <Button
              type="button"
              variant={liquid ? "outline" : "ghost"}
              size="xs"
              className={
                gamesEnabled && hasGamesOrder ? undefined : "invisible"
              }
              disabled={!gamesEnabled || !hasGamesOrder}
              onClick={() => setOrder("games", [])}
            >
              {desktop ? <RotateCcw data-icon="inline-start" /> : null}
              <Trans>恢复默认</Trans>
            </Button>
          }
        >
          <SettingsControl
            id="settings-feature-games"
            icon={Gamepad2}
            title={t`显示小游戏区`}
            description={
              desktop
                ? t`开启后在侧栏与首页显示小游戏，并可单独控制每款游戏`
                : t`开启后在首页显示小游戏，并可单独控制每款游戏`
            }
            compact
          >
            <Switch
              id="settings-feature-games"
              checked={gamesEnabled}
              onCheckedChange={toggleGamesCategory}
            />
          </SettingsControl>
          <CollapsibleMotion open={gamesEnabled}>
            <SortableCategoryList category="games" />
          </CollapsibleMotion>
        </SettingsGroup>
      ) : null}
    </div>
  );
}
