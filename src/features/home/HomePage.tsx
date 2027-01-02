import "./home-material.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  Search,
  SlidersHorizontal,
  TerminalSquare,
} from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent } from "react";

import AppPageLayout from "~/components/AppPageLayout";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { Button } from "~/components/ui/button";
import { StateView, SurfacePanel } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { useCommandPaletteStore } from "~/features/command-palette/store";
import GamesHubPage from "~/features/games/hub/GamesHubPage";
import { type ModuleDomain, moduleMetadata } from "~/lib/module-metadata";
import {
  isDesktopPlatform,
  isMacosPlatform,
  isMobilePlatform,
} from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSessionsStore } from "~/store/sessions";
import { useSettingsStore } from "~/store/settings";
import { useTransfersStore } from "~/store/transfers";

import {
  availableHomeEntries,
  type HomeCategory,
  homeCategoryLabels,
  type HomeEntry,
  moduleDomainLabels,
  orderedHomeEntries,
} from "./entries";
import { homeDescriptions } from "./home-descriptions";

const HUB_DOMAINS: readonly ModuleDomain[] = ["connect", "dev", "personal"];

/**
 * 工作台首页（概览 / 分类视图）：
 * 与侧栏及设置中心保持统一的细描边表面（bg-card/70 border-border/80）与线性图标语言，
 * 提供快捷命令搜索、活态连接/传输状态、上次访问继续入口与清晰分组模块网格。
 */
function HomePage({ category }: { category?: HomeCategory }) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const liquidDesktop = liquid && isDesktopPlatform();
  const desktop = useDesktopLayout();
  const navigate = useNavigate();
  const showGames = useSettingsStore((s) => s.showGames);
  const homeEntryVisibility = useSettingsStore((s) => s.homeEntryVisibility);
  const hiddenHomeCategories = useSettingsStore((s) => s.hiddenHomeCategories);
  const homeEntryOrder = useSettingsStore((s) => s.homeEntryOrder);
  const lastPage = useSettingsStore((s) => s.lastPage);
  const setShowGames = useSettingsStore((s) => s.setShowGames);
  const openPalette = useCommandPaletteStore((s) => s.setOpen);
  const activeSsh = useSessionsStore(
    (s) => s.sessions.filter((item) => item.status === "connected").length,
  );
  const runningTransfers = useTransfersStore(
    (s) => s.transfers.filter((item) => item.status === "running").length,
  );

  const selected =
    category === "games" && !showGames ? "tools" : (category ?? "tools");
  const entries = orderedHomeEntries(
    selected,
    homeEntryOrder[selected],
    availableHomeEntries,
  )
    .filter((entry) => homeEntryVisibility[entry.id] !== false)
    .filter(() => !hiddenHomeCategories.includes(selected));

  const lastEntry = lastPage
    ? availableHomeEntries.find(
        (entry) =>
          entry.id === lastPage &&
          homeEntryVisibility[entry.id] !== false &&
          !hiddenHomeCategories.includes(entry.category),
      )
    : undefined;
  const lastTitle = lastEntry?.title;

  // 分类放在路由中，使导航选中态与页面一致。
  const toggleGames = () => {
    const next = !showGames;
    setShowGames(next);
    void navigate({ to: "/", search: { category: next ? "games" : "tools" } });
  };

  // 快捷键监听只注册一次，通过 Effect Event 读取最新的 toggleGames。
  const handleGamesShortcut = useEffectEvent(() => {
    toggleGames();
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.key === "Process") return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], .xterm',
        )
      ) {
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        handleGamesShortcut();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const domainLabels = moduleDomainLabels;

  const isToolsHub = selected === "tools";
  const hasCustomOrder = (homeEntryOrder[selected]?.length ?? 0) > 0;
  const macos = isMacosPlatform();

  const leisureEntries = isToolsHub
    ? availableHomeEntries.filter(
        (entry) =>
          entry.category === "library" &&
          !hiddenHomeCategories.includes(entry.category) &&
          homeEntryVisibility[entry.id] !== false,
      )
    : [];

  if (selected === "games") return <GamesHubPage />;

  return (
    <MaterialPaintBoundary
      generation={`home:${selected}`}
      regionSelector="[data-home-page]"
      shellSelector="[data-home-page]"
    >
      <AppPageLayout
        liquidToolbar
        showHome={false}
        title={homeCategoryLabels[selected]}
        width={liquidDesktop ? "full" : "standard"}
        desktopHeaderMode={liquid && isToolsHub ? "title-only" : "default"}
        bottomInset="scroll"
        horizontalScroll={!liquid}
      >
        <div
          data-home-page=""
          data-material-paint-region=""
          className="flex flex-col gap-5"
        >
          {isToolsHub ? (
            <section
              aria-label={t`工作台快捷概览`}
              className="flex flex-col gap-3"
            >
              <div
                data-search-toolbar=""
                data-liquid-toolbar=""
                data-window-toolbar={liquid && desktop ? "" : undefined}
                data-tauri-drag-region={liquid && desktop ? "deep" : undefined}
                className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-2"
              >
                <button
                  type="button"
                  data-slot="home-search"
                  data-material-control={liquid ? "" : undefined}
                  data-ui-control={liquidDesktop ? "input-group" : undefined}
                  onClick={() => openPalette(true)}
                  className="border-border/80 bg-muted/35 text-muted-foreground hover:border-border hover:bg-muted/55 hover:text-foreground active:bg-muted/70 focus-visible:border-primary/60 focus-visible:ring-primary/15 flex h-11 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 text-sm transition-[background-color,border-color,box-shadow,color] outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 sm:h-9 sm:flex-1 sm:text-xs"
                >
                  {liquid ? (
                    <MaterialLayer
                      variant={liquidDesktop ? "field" : "search"}
                      interactive={false}
                    />
                  ) : null}
                  <span className="flex min-w-0 items-center gap-2">
                    <Search
                      aria-hidden
                      className="size-4 shrink-0 sm:size-3.5"
                    />
                    <span data-search-label="" className="truncate">
                      <Trans>搜索</Trans>
                    </span>
                  </span>
                  {!isMobilePlatform() ? (
                    <kbd className="text-muted-foreground/75 hidden shrink-0 font-mono text-[11px] md:inline">
                      {macos ? "⌘K" : "Ctrl K"}
                    </kbd>
                  ) : null}
                </button>
                {lastEntry ? (
                  <Button
                    data-home-continue=""
                    variant="soft"
                    size={liquid ? "default" : "sm"}
                    asChild
                    className="h-11 shrink-0 justify-between rounded-lg px-3.5 sm:h-9 sm:justify-center sm:px-2.5"
                  >
                    <Link {...lastEntry.link}>
                      <span>
                        <Trans>继续：{lastTitle}</Trans>
                      </span>
                      <ArrowUpRight data-icon="inline-end" />
                    </Link>
                  </Button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <StatusTile
                  to="/tools/ssh-sftp"
                  icon={<TerminalSquare className="size-4" />}
                  label={<Trans>SSH 连接</Trans>}
                  value={activeSsh > 0 ? String(activeSsh) : t`空闲`}
                  active={activeSsh > 0}
                  tone="ok"
                />
                <StatusTile
                  to="/activity"
                  search={{ tab: "tasks" }}
                  icon={<Activity className="size-4" />}
                  label={<Trans>进行中传输</Trans>}
                  value={
                    runningTransfers > 0 ? String(runningTransfers) : t`空闲`
                  }
                  active={runningTransfers > 0}
                  tone="primary"
                />
              </div>
            </section>
          ) : null}

          {entries.length === 0 && leisureEntries.length === 0 ? (
            <StateView
              kind="empty"
              icon={<SlidersHorizontal className="size-4" />}
              title={<Trans>当前分类暂无已显示的模块</Trans>}
              description={t`可在功能入口设置中重新开启需要的模块。`}
              action={
                <Button variant="soft" size="sm" asChild>
                  <Link to="/settings" search={{ panel: "features" }}>
                    <Trans>管理功能入口</Trans>
                  </Link>
                </Button>
              }
            />
          ) : isToolsHub && !hasCustomOrder ? (
            <div className="flex flex-col gap-5">
              {HUB_DOMAINS.map((domain) => {
                const group = entries.filter(
                  (entry) =>
                    (moduleMetadata(entry.id)?.domain ?? "dev") === domain,
                );
                if (group.length === 0) return null;
                return (
                  <SurfacePanel key={domain} className="flex flex-col gap-2">
                    <h2 className="text-muted-foreground px-1 text-xs font-medium tracking-wide">
                      {domainLabels[domain]}
                    </h2>
                    <EntryGrid entries={group} activeSsh={activeSsh} />
                  </SurfacePanel>
                );
              })}
              {leisureEntries.length > 0 ? (
                <SurfacePanel className="hidden flex-col gap-2 md:flex">
                  <h2 className="text-muted-foreground px-1 text-xs font-medium tracking-wide">
                    {domainLabels.leisure}
                  </h2>
                  <EntryGrid entries={leisureEntries} activeSsh={0} />
                </SurfacePanel>
              ) : null}
            </div>
          ) : (
            <EntryGrid entries={entries} activeSsh={activeSsh} />
          )}
        </div>
      </AppPageLayout>
    </MaterialPaintBoundary>
  );
}

function StatusTile({
  to,
  search,
  icon,
  label,
  value,
  active,
  tone,
}: {
  to: string;
  search?: Record<string, unknown>;
  icon: ReactNode;
  label: ReactNode;
  value: string;
  active: boolean;
  tone: "ok" | "primary";
}) {
  return (
    <Link
      to={to}
      search={search}
      data-home-status=""
      className="border-border/80 bg-card/70 hover:border-border hover:bg-accent/55 active:bg-accent/75 focus-visible:ring-ring flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 sm:gap-3 sm:px-3.5"
    >
      <span className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
        <span className="shrink-0">{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium tabular-nums">
        <span
          aria-hidden
          className={cn(
            "size-1.5 rounded-full",
            active
              ? tone === "ok"
                ? "bg-success"
                : "bg-primary"
              : "bg-muted-foreground/35",
          )}
        />
        <span className={active ? "text-foreground" : "text-muted-foreground"}>
          {value}
        </span>
      </span>
    </Link>
  );
}

function EntryGrid({
  entries,
  activeSsh,
}: {
  entries: HomeEntry[];
  activeSsh: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => {
        const Icon = entry.icon;
        const description = homeDescriptions[entry.id];
        const showLiveDot = entry.id === "ssh-sftp" && activeSsh > 0;
        return (
          <Link
            key={entry.id}
            {...entry.link}
            data-home-entry={entry.id}
            className="group border-border/80 bg-card/70 hover:border-border hover:bg-accent/55 active:bg-accent/75 focus-visible:ring-ring flex min-h-16 min-w-0 items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2"
          >
            <Icon
              aria-hidden
              className="text-muted-foreground group-hover:text-primary size-4.5 shrink-0 transition-colors"
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-sm font-medium">
                  {entry.title}
                </span>
                {showLiveDot ? (
                  <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums">
                    <span className="bg-success size-1.5 rounded-full" />
                    {activeSsh}
                  </span>
                ) : null}
              </span>
              {description ? (
                <span className="app-description mt-0.5 block truncate">
                  {description}
                </span>
              ) : null}
            </span>
            <ChevronRight
              aria-hidden
              className="text-muted-foreground/50 group-hover:text-muted-foreground size-4 shrink-0 transition-[opacity,transform,color] duration-150 ease-(--ease-ui-out) motion-reduce:transform-none motion-reduce:transition-none md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100 pointer-coarse:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
            />
          </Link>
        );
      })}
    </div>
  );
}

export default withLiquidPage(HomePage);
