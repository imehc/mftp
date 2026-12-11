import { Trans, useLingui } from "@lingui/react/macro";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  ChevronRight,
  History,
  Search,
  SlidersHorizontal,
  TerminalSquare,
} from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent } from "react";

import AppPageContent from "~/components/AppPageContent";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { useCommandPaletteStore } from "~/features/command-palette/store";
import { type ModuleDomain, moduleMetadata } from "~/lib/module-metadata";
import { useSessionsStore } from "~/store/sessions";
import { useSettingsStore } from "~/store/settings";
import { useTransfersStore } from "~/store/transfers";

import {
  availableHomeEntries,
  type HomeCategory,
  homeCategoryLabels,
  type HomeEntry,
  orderedHomeEntries,
} from "./entries";
import { homeDescriptions } from "./home-descriptions";

const HUB_DOMAINS: readonly ModuleDomain[] = ["connect", "dev", "personal"];

export default function HomePage({ category }: { category?: HomeCategory }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const showGames = useSettingsStore((s) => s.showGames);
  const homeEntryVisibility = useSettingsStore((s) => s.homeEntryVisibility);
  const hiddenHomeCategories = useSettingsStore((s) => s.hiddenHomeCategories);
  const homeEntryOrder = useSettingsStore((s) => s.homeEntryOrder);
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
      if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        handleGamesShortcut();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const domainLabels: Record<ModuleDomain, ReactNode> = {
    connect: <Trans>连接与传输</Trans>,
    dev: <Trans>开发与工具</Trans>,
    personal: <Trans>个人空间</Trans>,
    leisure: <Trans>内容与休闲</Trans>,
  };

  const isToolsHub = selected === "tools";
  const hasCustomOrder = (homeEntryOrder[selected]?.length ?? 0) > 0;

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        showHome={false}
        title={homeCategoryLabels[selected]}
        trailing={
          selected === "games" ? (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/games/history">
                <History />
                <Trans>游戏历史</Trans>
              </Link>
            </Button>
          ) : undefined
        }
      />
      <AppPageContent bottomInset="scroll">
        {isToolsHub ? (
          <div className="border-border flex flex-wrap items-center gap-x-5 gap-y-2 border-b pb-3 text-xs">
            <Link
              to="/tools/ssh-sftp"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
            >
              <TerminalSquare aria-hidden className="size-3.5" />
              <span>
                <Trans>活跃 SSH：{activeSsh}</Trans>
              </span>
            </Link>
            <Link
              to="/activity"
              search={{ tab: "tasks" }}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
            >
              <Activity aria-hidden className="size-3.5" />
              <span>
                <Trans>进行中传输：{runningTransfers}</Trans>
              </span>
            </Link>
            <button
              type="button"
              onClick={() => openPalette(true)}
              className="text-muted-foreground hover:text-foreground ml-auto inline-flex cursor-pointer items-center gap-1.5 transition-colors"
            >
              <Search aria-hidden className="size-3.5" />
              <span>
                <Trans>命令面板</Trans>
              </span>
              <kbd className="text-muted-foreground/75 hidden font-mono text-[11px] sm:inline">
                ⌘K
              </kbd>
            </button>
          </div>
        ) : null}

        {entries.length === 0 ? (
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
                <section key={domain} className="flex flex-col gap-2">
                  <h2 className="text-muted-foreground px-1 text-xs font-medium tracking-wide">
                    {domainLabels[domain]}
                  </h2>
                  <EntryGrid entries={group} />
                </section>
              );
            })}
          </div>
        ) : (
          <EntryGrid entries={entries} />
        )}
      </AppPageContent>
    </main>
  );
}

function EntryGrid({ entries }: { entries: HomeEntry[] }) {
  return (
    <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => {
        const Icon = entry.icon;
        const description = homeDescriptions[entry.id];
        return (
          <Link
            key={entry.id}
            {...entry.link}
            className="group hover:bg-accent focus-visible:ring-ring flex min-h-16 min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors outline-none focus-visible:ring-2"
          >
            <span className="bg-muted text-muted-foreground group-hover:bg-accent-soft group-hover:text-primary flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors">
              <Icon className="size-4.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {entry.title}
              </span>
              {description ? (
                <span className="app-description mt-0.5 block truncate">
                  {description}
                </span>
              ) : null}
            </span>
            <ChevronRight
              aria-hidden
              className="text-muted-foreground/50 group-hover:text-muted-foreground size-4 shrink-0 transition-colors"
            />
          </Link>
        );
      })}
    </div>
  );
}
