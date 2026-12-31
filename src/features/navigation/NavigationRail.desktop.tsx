import { Trans, useLingui } from "@lingui/react/macro";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight, Gamepad2, Home, Search, Settings } from "lucide-react";
import { m } from "motion/react";
import { lazy, type ReactNode, Suspense, useState } from "react";

import { preloadLiquidDialogSurface } from "~/components/liquid-glass/dialog/MaterialDialogSurface";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { warmLiquidMaterial } from "~/components/liquid-glass/preload";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { CollapsibleMotion } from "~/components/motion";
import { SidebarDivider } from "~/components/workbench/SidebarDivider";
import ActivityEntry from "~/features/activity/ActivityEntry";
import { useCommandPaletteStore } from "~/features/command-palette/store";
import {
  availableHomeEntries,
  isHomeEntryVisible,
  moduleDomainLabels,
} from "~/features/home/entries";
import LanStatusBadge from "~/features/lan-transfer/LanStatusBadge";
import McpStatusBadge from "~/features/mcp/McpStatusEntry";
import { useMiniPlayerSurface } from "~/features/music/player/visibility";
import type { EntryStatusVariant } from "~/features/navigation/EntryStatusBadge";
import SshSftpStatusBadge from "~/features/ssh-sftp/SshSftpStatusBadge";
import {
  type ModuleDomain,
  type ModuleId,
  moduleMetadata,
} from "~/lib/module-metadata";
import { INDICATOR_SPRING } from "~/lib/motion";
import { isMacosPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

import type { NavigationSection } from "./NavigationItems";

const SidebarMiniPlayer = lazy(
  () => import("~/features/music/player/SidebarMiniPlayer"),
);

interface SidebarEntry {
  id: string;
  label: ReactNode;
  tooltip: string;
  icon: ReactNode;
  to: string;
  search?: Record<string, unknown>;
  match: (pathname: string, search: Record<string, unknown>) => boolean;
  badge: (variant: EntryStatusVariant) => ReactNode;
}

const DOMAIN_ORDER: readonly ModuleDomain[] = [
  "connect",
  "dev",
  "personal",
  "leisure",
];

/** 桌面端可折叠分组主侧边栏：只放一级工作模块，设置子项统一归属设置二级侧栏。 */
export default function NavigationRailDesktop({
  active,
}: {
  active: NavigationSection;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const search = useRouterState({
    select: (state) => state.location.search as Record<string, unknown>,
  });
  const navCollapsed = useSettingsStore((state) => state.navCollapsed);
  const setNavCollapsed = useSettingsStore((state) => state.setNavCollapsed);
  const collapsedDomains = useSettingsStore((state) => state.collapsedDomains);
  const toggleDomainCollapsed = useSettingsStore(
    (state) => state.toggleDomainCollapsed,
  );
  const showGames = useSettingsStore((state) => state.showGames);
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const visibility = useSettingsStore((state) => state.homeEntryVisibility);
  const openPalette = useCommandPaletteStore((state) => state.setOpen);
  const miniPlayerSurface = useMiniPlayerSurface();
  const [sidebarPlayerActivated, setSidebarPlayerActivated] = useState(
    miniPlayerSurface === "sidebar",
  );
  if (miniPlayerSurface === "sidebar" && !sidebarPlayerActivated) {
    setSidebarPlayerActivated(true);
  }
  const macos = isMacosPlatform();

  function preloadSearchMaterial() {
    if (!liquid) return;
    warmLiquidMaterial();
    void preloadLiquidDialogSurface().catch(() => {
      // 预取失败沿用共享弹窗的静态材质，不阻止搜索入口。
    });
  }

  const domainLabels = moduleDomainLabels;

  const tooltipMap: Partial<Record<ModuleId, string>> = {
    "ssh-sftp": "SSH / SFTP",
    "lan-transfer": t`局域网传输`,
    "agent-sessions": t`Agent 会话`,
    crypto: t`加解密`,
    "media-compress": t`媒体处理`,
    formatter: t`格式化`,
    translation: t`翻译`,
    vault: t`密码本`,
    todo: t`待办事项`,
    library: t`古诗词`,
    music: t`音乐`,
  };

  const visibleEntries = availableHomeEntries.filter(
    (entry) =>
      entry.category !== "games" &&
      isHomeEntryVisible(entry, { showGames, hiddenCategories, visibility }),
  );

  const grouped = new Map<ModuleDomain, SidebarEntry[]>(
    DOMAIN_ORDER.map((domain) => [domain, []]),
  );

  for (const entry of visibleEntries) {
    const domain = moduleMetadata(entry.id)?.domain ?? "dev";
    const Icon = entry.icon;
    const to = typeof entry.link.to === "string" ? entry.link.to : "/";
    const linkSearch =
      entry.link.search && typeof entry.link.search === "object"
        ? (entry.link.search as Record<string, unknown>)
        : undefined;
    grouped.get(domain)?.push({
      id: entry.id,
      label: entry.title,
      tooltip: tooltipMap[entry.id] ?? entry.id,
      icon: <Icon aria-hidden className="size-4 shrink-0" />,
      to,
      search: linkSearch,
      match: (path) =>
        to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`),
      badge: (variant) => {
        if (entry.id === "ssh-sftp")
          return <SshSftpStatusBadge variant={variant} />;
        if (entry.id === "lan-transfer")
          return <LanStatusBadge variant={variant} />;
        return null;
      },
    });
  }

  if (showGames && !hiddenCategories.includes("games")) {
    grouped.get("leisure")?.push({
      id: "games",
      label: <Trans>小游戏</Trans>,
      tooltip: t`小游戏`,
      icon: <Gamepad2 aria-hidden className="size-4 shrink-0" />,
      to: "/",
      search: { category: "games" },
      match: (path, query) =>
        path.startsWith("/games/") ||
        (path === "/" && query.category === "games"),
      badge: () => null,
    });
  }

  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const isHubActive = normalizedPath === "/" && search.category !== "games";
  const isSettingsActive = active === "settings";

  const activeGroups = DOMAIN_ORDER.map((domain) => ({
    domain,
    entries: grouped.get(domain) ?? [],
  })).filter((group) => group.entries.length > 0);

  return (
    <aside
      data-slot="workbench-sidebar"
      className={cn(
        "border-sidebar-border bg-sidebar text-sidebar-foreground relative flex shrink-0 flex-col border-r transition-[width] duration-200 select-none motion-reduce:transition-none",
        navCollapsed ? "w-14" : "w-52",
      )}
    >
      <SidebarDivider
        collapsed={navCollapsed}
        onToggle={() => setNavCollapsed(!navCollapsed)}
        label={navCollapsed ? t`展开侧栏` : t`收起侧栏`}
      />
      {/* 顶部仅保留原生窗口控制和拖动安全区。 */}
      <div
        data-slot="sidebar-header"
        data-tauri-drag-region
        className="flex h-11 shrink-0 items-center px-3.5"
      />

      {/* 全局 ⌘K 命令面板入口：与下方导航项保持同一垂直中轴线。 */}
      <div className="px-2 pb-2">
        <button
          type="button"
          data-slot="sidebar-search"
          data-material-control=""
          onPointerEnter={preloadSearchMaterial}
          onFocus={preloadSearchMaterial}
          onClick={() => openPalette(true)}
          aria-label={t`搜索`}
          title={t`搜索`}
          className={cn(
            "border-sidebar-border bg-background/70 text-muted-foreground hover:bg-background hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring flex h-8 w-full cursor-pointer items-center rounded-lg border px-2 text-xs transition-colors outline-none focus-visible:ring-2",
            navCollapsed ? "justify-center px-0" : "justify-between gap-2",
          )}
        >
          <MaterialLayer variant="search" interactive={false} />
          <span className="flex min-w-0 items-center gap-2">
            <Search aria-hidden className="size-3.5 shrink-0" />
            {!navCollapsed ? (
              <span className="truncate">
                <Trans>搜索</Trans>
              </span>
            ) : null}
          </span>
          {!navCollapsed ? (
            <kbd className="text-muted-foreground/75 shrink-0 font-mono text-[10.5px]">
              {macos ? "⌘K" : "Ctrl K"}
            </kbd>
          ) : null}
        </button>
      </div>

      <nav
        aria-label={t`应用主导航`}
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-y-contain px-2 pb-3"
      >
        <Link
          to="/"
          search={{ category: "tools" }}
          aria-current={isHubActive ? "page" : undefined}
          data-material-navigation-item=""
          aria-label={navCollapsed ? t`概览` : undefined}
          title={navCollapsed ? t`概览` : undefined}
          className={cn(
            "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring relative flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-[13px] transition-colors outline-none focus-visible:ring-2",
            isHubActive
              ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
              : "text-sidebar-foreground/75",
            navCollapsed && "justify-center px-0",
          )}
        >
          {liquid && isHubActive ? <MaterialLayer variant="selection" /> : null}
          {isHubActive ? (
            <m.span
              data-material-navigation-indicator=""
              layoutId="desktop-nav-active-bar"
              transition={INDICATOR_SPRING}
              aria-hidden
              className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full"
            />
          ) : null}
          <Home
            aria-hidden
            className={cn("size-4 shrink-0", isHubActive && "text-primary")}
          />
          {!navCollapsed ? (
            <span className="truncate">
              <Trans>概览</Trans>
            </span>
          ) : null}
        </Link>

        {activeGroups.map(({ domain, entries }) => {
          const domainCollapsed = !navCollapsed && !!collapsedDomains[domain];
          return (
            <div key={domain} className="flex shrink-0 flex-col gap-0.5">
              {navCollapsed ? (
                <div
                  aria-hidden
                  className="bg-sidebar-border mx-1.5 my-1 h-px"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => toggleDomainCollapsed(domain)}
                  aria-expanded={!domainCollapsed}
                  className="text-muted-foreground/80 hover:text-sidebar-foreground focus-visible:ring-sidebar-ring flex h-6 w-full cursor-pointer items-center justify-between rounded-md px-2 text-[11px] font-medium transition-colors outline-none focus-visible:ring-2"
                >
                  <span className="truncate">{domainLabels[domain]}</span>
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "size-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
                      !domainCollapsed && "rotate-90",
                    )}
                  />
                </button>
              )}
              <CollapsibleMotion
                open={!domainCollapsed}
                innerClassName="flex flex-col gap-0.5"
              >
                {entries.map((entry) => {
                  const current = entry.match(normalizedPath, search);
                  return (
                    <Link
                      key={entry.id}
                      to={entry.to}
                      search={entry.search}
                      preload="intent"
                      aria-current={current ? "page" : undefined}
                      data-material-navigation-item=""
                      aria-label={navCollapsed ? entry.tooltip : undefined}
                      title={navCollapsed ? entry.tooltip : undefined}
                      className={cn(
                        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring relative flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-[13px] transition-colors outline-none focus-visible:ring-2",
                        current
                          ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                          : "text-sidebar-foreground/75",
                        navCollapsed && "justify-center px-0",
                      )}
                    >
                      {liquid && current ? (
                        <MaterialLayer variant="selection" />
                      ) : null}
                      {current ? (
                        <m.span
                          data-material-navigation-indicator=""
                          layoutId="desktop-nav-active-bar"
                          transition={INDICATOR_SPRING}
                          aria-hidden
                          className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full"
                        />
                      ) : null}
                      <span
                        className={cn(
                          "relative flex shrink-0 items-center",
                          current && "text-primary",
                        )}
                      >
                        {entry.icon}
                        {navCollapsed ? entry.badge("overlay") : null}
                      </span>
                      {!navCollapsed ? (
                        <>
                          <span className="min-w-0 flex-1 truncate">
                            {entry.label}
                          </span>
                          {entry.badge("trailing")}
                        </>
                      ) : null}
                    </Link>
                  );
                })}
              </CollapsibleMotion>
            </div>
          );
        })}
      </nav>

      {/* 底部播放条收纳进侧栏时的轻量微胶囊（按需懒加载，激活后保持挂载以完整播放退场动画） */}
      {sidebarPlayerActivated ? (
        <Suspense fallback={null}>
          <SidebarMiniPlayer collapsed={navCollapsed} />
        </Suspense>
      ) : null}

      {/* 底部常驻：统一活动/任务入口与设置；MCP 运行状态只作为设置行的状态点徽标 */}
      <div className="border-sidebar-border flex shrink-0 flex-col gap-0.5 border-t px-2 pt-2 pb-[max(0.5rem,var(--safe-bottom,0px))]">
        <ActivityEntry variant="sidebar" collapsed={navCollapsed} />
        <div className="flex items-center">
          <Link
            to="/settings"
            onPointerEnter={liquid ? warmLiquidMaterial : undefined}
            onFocus={liquid ? warmLiquidMaterial : undefined}
            onPointerDown={liquid ? warmLiquidMaterial : undefined}
            onClick={liquid ? warmLiquidMaterial : undefined}
            aria-current={isSettingsActive ? "page" : undefined}
            data-material-navigation-item=""
            aria-label={navCollapsed ? t`设置` : undefined}
            title={navCollapsed ? t`设置` : undefined}
            className={cn(
              "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring relative flex h-8 min-w-0 flex-1 shrink-0 items-center gap-2 rounded-md px-2 text-[13px] transition-colors outline-none focus-visible:ring-2",
              isSettingsActive
                ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                : "text-sidebar-foreground/75",
              navCollapsed && "justify-center px-0",
            )}
          >
            {liquid && isSettingsActive ? (
              <MaterialLayer variant="selection" />
            ) : null}
            {isSettingsActive ? (
              <m.span
                data-material-navigation-indicator=""
                layoutId="desktop-nav-active-bar"
                transition={INDICATOR_SPRING}
                aria-hidden
                className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full"
              />
            ) : null}
            <span className="relative flex shrink-0 items-center">
              <Settings
                aria-hidden
                className={cn(
                  "size-4 shrink-0",
                  isSettingsActive && "text-primary",
                )}
              />
              {navCollapsed ? <McpStatusBadge variant="overlay" /> : null}
            </span>
            {!navCollapsed ? (
              <>
                <span className="truncate">
                  <Trans>设置</Trans>
                </span>
                <McpStatusBadge />
              </>
            ) : null}
          </Link>
        </div>
      </div>
    </aside>
  );
}
