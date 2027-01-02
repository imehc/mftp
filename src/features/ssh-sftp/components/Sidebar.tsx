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
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowUpDown,
  Check,
  KeyRound,
  ListFilter,
  Plus,
  Server,
  X,
} from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { useState } from "react";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  InlineErrorBanner,
  SearchInput,
  StateView,
} from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useSshPaneScroll } from "~/features/ssh-sftp/SshSftpMaterial";
import { describeError } from "~/lib/errors";
import { COLLAPSE_TRANSITION } from "~/lib/motion";
import { useHostsStore } from "~/store/hosts";
import { useSettingsStore } from "~/store/settings";
import type { Host, Session } from "~/types";

import HostRow from "./hosts/HostRow";
import { HostToolbarActions } from "./hosts/HostToolbarActions";
import SortableHostRow from "./hosts/SortableHostRow";

interface SidebarProps {
  /** 移动端抽屉模式下显示顶部关闭与快捷创建栏；桌面端已由页头承载。 */
  overlay?: boolean;
  activeId: string | null;
  sessionByHost: Map<string, Session>;
  disconnecting: Set<string>;
  onCloseOverlay?: () => void;
  onConnect: (host: Host, view?: Session["view"]) => void;
  onDisconnect: (host: Host) => void;
  onCopyAddress: (host: Host) => void;
  onCreateHost: () => void;
  onEditHost: (host: Host) => void;
  onDeleteHost: (host: Host) => void;
  onOpenKeys: () => void;
  onReorder: (orderedIds: string[]) => Promise<void>;
}

/**
 * SSH 主机主列表侧栏：
 * 与密码本（VaultTool）及 SplitWorkbench 保持统一的 `bg-canvas/55` 表面、
 * 顶部搜索与状态胶囊筛选、紧凑高亮行和空态直操作。
 */
export default function Sidebar({
  overlay = false,
  activeId,
  sessionByHost,
  disconnecting,
  onCloseOverlay,
  onConnect,
  onDisconnect,
  onCopyAddress,
  onCreateHost,
  onEditHost,
  onDeleteHost,
  onOpenKeys,
  onReorder,
}: SidebarProps) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const liquidPage = useLiquidPageActive();
  const singleRowToolbar = liquidPage && !overlay;
  const { ref: scrollRef } = useSshPaneScroll(overlay ? "overlay" : "sidebar");
  const hosts = useHostsStore((s) => s.hosts);
  const loadError = useHostsStore((s) => s.loadError);
  const loading = useHostsStore((s) => s.loading);
  const retryLoad = useHostsStore((s) => s.ensureLoaded);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "connected">("all");
  const [searchFocused, setSearchFocused] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const [mobileSortMode, setMobileSortMode] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 180,
        tolerance: 6,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const connectedCount = hosts.filter(
    (h) => sessionByHost.get(h.id)?.status === "connected",
  ).length;
  const effectiveScope = connectedCount === 0 ? "all" : scope;

  const filtered = (() => {
    const q = query.trim().toLowerCase();
    return hosts.filter((h) => {
      if (
        effectiveScope === "connected" &&
        sessionByHost.get(h.id)?.status !== "connected"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        h.label.toLowerCase().includes(q) ||
        h.host.toLowerCase().includes(q) ||
        h.username.toLowerCase().includes(q)
      );
    });
  })();

  const hasFilters = query.trim().length > 0 || effectiveScope !== "all";
  const hasSortableList = !hasFilters && filtered.length > 1;
  const canSortHosts = hasSortableList && (!overlay || mobileSortMode);
  const sortableHostIds = hosts.map((host) => host.id);

  async function onHostDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sortableHostIds.indexOf(String(active.id));
    const newIndex = sortableHostIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const orderedIds = arrayMove(sortableHostIds, oldIndex, newIndex);
    await onReorder(orderedIds);
  }

  function renderHostRow(host: Host) {
    const session = sessionByHost.get(host.id);
    const isConnecting = session?.status === "connecting";
    const isDisconnecting = disconnecting.has(host.id);
    const isActive = !!session && session.id === activeId;
    return (
      <HostRow
        host={host}
        active={isActive}
        session={session}
        busy={isConnecting || isDisconnecting}
        disableContextMenu={overlay}
        onConnect={() => onConnect(host, "terminal")}
        onOpenSftp={() => onConnect(host, "sftp")}
        onDisconnect={() => onDisconnect(host)}
        onCopyAddress={() => onCopyAddress(host)}
        onEdit={() => onEditHost(host)}
        onDelete={() => onDeleteHost(host)}
      />
    );
  }

  return (
    <aside
      ref={scrollRef}
      data-ssh-scroll-pane=""
      data-ssh-host-sidebar=""
      data-material-paint-region=""
      className="workbench-pane bg-canvas/55 flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
    >
      {liquid && !overlay && !liquidPage ? (
        <div
          data-ssh-pane-fixed=""
          data-ssh-host-toolbar=""
          data-liquid-toolbar=""
          className="flex shrink-0 items-center gap-2 px-3 pt-3"
        >
          <ActionGroup aria-label={t`主机操作`} className="ml-auto">
            <ActionGroupItem
              size="icon-sm"
              aria-label={t`密钥管理`}
              onClick={onOpenKeys}
            >
              <KeyRound />
            </ActionGroupItem>
            <ActionGroupItem
              size="icon-sm"
              aria-label={t`新建主机`}
              onClick={onCreateHost}
            >
              <Plus />
            </ActionGroupItem>
          </ActionGroup>
        </div>
      ) : null}
      {overlay ? (
        <div
          data-ssh-pane-fixed=""
          data-liquid-toolbar=""
          className="border-border/70 flex min-h-13 shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Server aria-hidden className="text-muted-foreground size-4" />
            <Trans>主机列表</Trans>
          </span>
          <div className="flex items-center gap-1">
            {hasSortableList ? (
              <Button
                variant={mobileSortMode ? "soft" : "ghost"}
                size="icon-sm"
                aria-label={mobileSortMode ? t`完成排序` : t`调整顺序`}
                title={mobileSortMode ? t`完成排序` : t`调整顺序`}
                aria-pressed={mobileSortMode}
                onClick={() => setMobileSortMode((current) => !current)}
              >
                {mobileSortMode ? <Check /> : <ArrowUpDown />}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`密钥管理`}
              onClick={onOpenKeys}
            >
              <KeyRound />
            </Button>
            <Button
              variant="soft"
              size="icon-sm"
              aria-label={t`新建主机`}
              onClick={onCreateHost}
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`关闭`}
              onClick={onCloseOverlay}
            >
              <X />
            </Button>
          </div>
        </div>
      ) : null}

      {/* 搜索节点持续挂载，桌面液态模式在右侧补充固定操作组。 */}
      <div
        data-ssh-pane-fixed=""
        data-ssh-host-toolbar={singleRowToolbar ? "" : undefined}
        data-ssh-host-filters=""
        data-search-toolbar=""
        data-liquid-toolbar=""
        className="border-border/70 flex shrink-0 flex-col gap-2 border-b p-2.5"
        onFocusCapture={(event) => {
          if (
            !singleRowToolbar &&
            event.target.closest('[data-slot="search-input"]')
          ) {
            setSearchFocused(true);
          }
        }}
        onBlurCapture={(event) => {
          if (
            !scopeOpen &&
            event.currentTarget.contains(event.target) &&
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            setSearchFocused(false);
          }
        }}
      >
        <SearchInput
          materialVariant={liquid ? "field" : "control"}
          size={liquid ? "sm" : "default"}
          value={query}
          onValueChange={setQuery}
          placeholder={t`搜索`}
          aria-label={t`搜索主机`}
        />
        {singleRowToolbar ? (
          <HostToolbarActions
            scope={effectiveScope}
            hostCount={hosts.length}
            connectedCount={connectedCount}
            onScopeChange={setScope}
            onCreateHost={onCreateHost}
            onOpenKeys={onOpenKeys}
          />
        ) : connectedCount > 0 && liquid ? (
          <Select
            value={effectiveScope}
            open={scopeOpen}
            onOpenChange={setScopeOpen}
            onValueChange={(value) => {
              if (value === "all" || value === "connected") setScope(value);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={t`主机筛选`}
              title={`${effectiveScope === "all" ? t`全部` : t`已连接`} ${effectiveScope === "all" ? hosts.length : connectedCount}`}
              data-ssh-host-scope=""
              data-collapsed={searchFocused || undefined}
              className="shrink-0"
            >
              <m.span
                initial={false}
                animate={{
                  width: searchFocused ? 0 : "auto",
                  opacity: searchFocused ? 0 : 1,
                }}
                transition={
                  reducedMotion ? { duration: 0 } : COLLAPSE_TRANSITION
                }
                className="flex shrink-0 overflow-hidden"
              >
                <SelectValue />
              </m.span>
              <span data-ssh-host-scope-icon="">
                <ListFilter aria-hidden className="size-4" />
              </span>
            </SelectTrigger>
            <SelectContent align="end">
              <SelectGroup>
                <SelectItem value="all">
                  <Trans>全部</Trans> <span>{hosts.length}</span>
                </SelectItem>
                <SelectItem value="connected">
                  <span
                    aria-hidden
                    className="bg-success size-1.5 shrink-0 rounded-full"
                  />
                  <Trans>已连接</Trans> <span>{connectedCount}</span>
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : connectedCount > 0 ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={cn(
                "min-h-9 shrink-0 cursor-pointer rounded-md px-3 py-1 text-xs tabular-nums transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:px-2 md:py-0.5",
                effectiveScope === "all"
                  ? "bg-accent-soft text-primary font-medium"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <Trans>全部</Trans>{" "}
              <span className="opacity-70">{hosts.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setScope("connected")}
              className={cn(
                "inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 text-xs tabular-nums transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:px-2 md:py-0.5",
                effectiveScope === "connected"
                  ? "bg-accent-soft text-primary font-medium"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <span className="bg-success size-1.5 rounded-full" />
              <Trans>已连接</Trans>{" "}
              <span className="opacity-70">{connectedCount}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div
        data-ssh-pane-scroller=""
        className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto px-2 py-2"
      >
        {loadError ? (
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={() => void retryLoad().catch(() => undefined)}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(loadError, t)}
          </InlineErrorBanner>
        ) : loading && hosts.length === 0 ? (
          <StateView kind="loading" title={<Trans>加载中…</Trans>} />
        ) : filtered.length === 0 ? (
          <StateView
            kind="empty"
            className="py-8"
            icon={<Server className="size-4" />}
            title={hosts.length === 0 ? t`暂无主机` : t`无匹配结果`}
            description={
              hosts.length === 0
                ? t`添加 SSH 主机以开始连接`
                : t`换个关键词试试`
            }
            action={
              hosts.length === 0 ? (
                <Button variant="soft" size="sm" onClick={onCreateHost}>
                  <Plus data-icon="inline-start" />
                  <Trans>新建主机</Trans>
                </Button>
              ) : (
                <Button
                  variant="soft"
                  size="xs"
                  onClick={() => {
                    setQuery("");
                    setScope("all");
                  }}
                >
                  <Trans>清除筛选</Trans>
                </Button>
              )
            }
          />
        ) : canSortHosts ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onHostDragEnd}
          >
            <SortableContext
              items={sortableHostIds}
              strategy={verticalListSortingStrategy}
            >
              <ul className="flex flex-col gap-0.5">
                {filtered.map((host) => (
                  <SortableHostRow
                    key={host.id}
                    id={host.id}
                    active={sessionByHost.get(host.id)?.id === activeId}
                  >
                    {renderHostRow(host)}
                  </SortableHostRow>
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {filtered.map((host) => (
              <li
                key={host.id}
                data-ssh-host-item=""
                data-active={
                  sessionByHost.get(host.id)?.id === activeId || undefined
                }
                className="group relative"
              >
                {liquid && sessionByHost.get(host.id)?.id === activeId ? (
                  <MaterialLayer variant="selection" />
                ) : null}
                {renderHostRow(host)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <MaterialScrollEdges namespace="ssh-pane-scroll" />
    </aside>
  );
}
