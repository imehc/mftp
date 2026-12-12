import { Trans, useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  Activity,
  Bot,
  Database,
  Gamepad2,
  Home,
  Info,
  Languages,
  Moon,
  Palette,
  PanelLeft,
  Search,
  Server,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useRef, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  availableHomeEntries,
  currentHomePlatform,
} from "~/features/home/entries";
import {
  type ColorTheme,
  colorThemes,
  resolveColorTheme,
} from "~/lib/color-theme";
import { moduleAvailableOn, moduleMetadata } from "~/lib/module-metadata";
import { useHostsStore } from "~/store/hosts";
import { useSessionsStore } from "~/store/sessions";
import { useSettingsStore } from "~/store/settings";

import { useCommandPaletteStore } from "./store";

interface CommandItem {
  id: string;
  label: ReactNode;
  keywords: string;
  group: string;
  icon: ReactNode;
  run: () => void;
}

/**
 * 全局命令面板（⌘K / Ctrl+K）：
 * 统一承载跨模块跳转、SSH 主机直连、设置子面板直达与快捷外观切换，
 * 让多模块工作台无需反复返回首页即可一步抵达目标。
 */
export default function CommandPalette() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const open = useCommandPaletteStore((state) => state.open);
  const setOpen = useCommandPaletteStore((state) => state.setOpen);
  const { resolvedTheme, setTheme } = useTheme();
  const navCollapsed = useSettingsStore((state) => state.navCollapsed);
  const setNavCollapsed = useSettingsStore((state) => state.setNavCollapsed);
  const showGames = useSettingsStore((state) => state.showGames);
  const setShowGames = useSettingsStore((state) => state.setShowGames);
  const setColorTheme = useSettingsStore((state) => state.setColorTheme);
  const hosts = useHostsStore((state) => state.hosts);
  const openSession = useSessionsStore((state) => state.openSession);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setQuery("");
      setActiveIndex(0);
    }
    setOpen(nextOpen);
  }

  useEffect(() => {
    if (!open) return;
    // 打开面板时按需预加载主机列表，不阻塞面板弹出。
    void useHostsStore.getState().ensureLoaded();
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const mcpModule = moduleMetadata("mcp");
  const hasMcp =
    !!mcpModule && moduleAvailableOn(mcpModule, currentHomePlatform);

  const items: CommandItem[] = [
    {
      id: "nav:home",
      label: <Trans>概览工作台</Trans>,
      keywords: "home hub overview 首页 概览 工作台",
      group: t`导航`,
      icon: <Home className="size-4" />,
      run: () => void navigate({ to: "/", search: { category: "tools" } }),
    },
    ...availableHomeEntries
      .filter((entry) => entry.category !== "games" || showGames)
      .map((entry) => {
        const Icon = entry.icon;
        return {
          id: `mod:${entry.id}`,
          label: entry.title,
          keywords: `${entry.id} ${entry.category}`,
          group: entry.category === "games" ? t`小游戏` : t`模块`,
          icon: <Icon className="size-4" />,
          run: () => void navigate(entry.link),
        };
      }),
    ...(hasMcp
      ? [
          {
            id: "mod:mcp",
            label: <Trans>本机 MCP 服务</Trans>,
            keywords: "mcp agent server token 服务",
            group: t`模块`,
            icon: <Bot className="size-4" />,
            run: () =>
              void navigate({ to: "/settings", search: { panel: "mcp" } }),
          },
        ]
      : []),
    ...hosts.map((host) => ({
      id: `host:${host.id}`,
      label: `${host.label} (${host.username}@${host.host})`,
      keywords: `ssh sftp host server ${host.label} ${host.host} ${host.username}`,
      group: t`SSH 主机`,
      icon: <Server className="size-4" />,
      run: () => {
        void navigate({ to: "/tools/ssh-sftp" });
        void openSession(host);
      },
    })),
    {
      id: "nav:activity",
      label: <Trans>活动与日志</Trans>,
      keywords: "activity tasks logs transfer 活动 任务 日志 传输",
      group: t`导航`,
      icon: <Activity className="size-4" />,
      run: () => void navigate({ to: "/activity" }),
    },
    {
      id: "nav:settings",
      label: <Trans>设置</Trans>,
      keywords: "settings preferences 设置 偏好",
      group: t`设置`,
      icon: <Settings className="size-4" />,
      run: () => void navigate({ to: "/settings" }),
    },
    {
      id: "nav:settings-ai",
      label: <Trans>AI 服务配置</Trans>,
      keywords: "ai provider model openai anthropic 模型 配置",
      group: t`设置`,
      icon: <Sparkles className="size-4" />,
      run: () => void navigate({ to: "/settings", search: { panel: "ai" } }),
    },
    {
      id: "nav:settings-data",
      label: <Trans>数据备份与导入导出</Trans>,
      keywords: "data export import backup 备份 导入 导出 数据",
      group: t`设置`,
      icon: <Database className="size-4" />,
      run: () => void navigate({ to: "/settings", search: { panel: "data" } }),
    },
    {
      id: "nav:settings-translation",
      label: <Trans>翻译与划词设置</Trans>,
      keywords: "translation selection 翻译 划词",
      group: t`设置`,
      icon: <Languages className="size-4" />,
      run: () =>
        void navigate({ to: "/settings", search: { panel: "translation" } }),
    },
    {
      id: "nav:settings-features",
      label: <Trans>功能入口管理</Trans>,
      keywords: "features entries menu 功能 入口 隐藏",
      group: t`设置`,
      icon: <SlidersHorizontal className="size-4" />,
      run: () =>
        void navigate({ to: "/settings", search: { panel: "features" } }),
    },
    {
      id: "nav:about",
      label: <Trans>关于与存储明细</Trans>,
      keywords: "about storage version update 关于 版本 存储",
      group: t`设置`,
      icon: <Info className="size-4" />,
      run: () => void navigate({ to: "/settings", search: { panel: "about" } }),
    },
    {
      id: "act:theme-mode",
      label:
        resolvedTheme === "dark" ? (
          <Trans>切换为浅色外观</Trans>
        ) : (
          <Trans>切换为深色外观</Trans>
        ),
      keywords: "dark light theme appearance 浅色 深色 暗黑 外观",
      group: t`快捷操作`,
      icon:
        resolvedTheme === "dark" ? (
          <Sun className="size-4" />
        ) : (
          <Moon className="size-4" />
        ),
      run: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
    },
    {
      id: "act:sidebar",
      label: navCollapsed ? (
        <Trans>展开桌面侧栏</Trans>
      ) : (
        <Trans>折叠桌面侧栏</Trans>
      ),
      keywords: "sidebar collapse rail 侧栏 折叠 展开",
      group: t`快捷操作`,
      icon: <PanelLeft className="size-4" />,
      run: () => setNavCollapsed(!navCollapsed),
    },
    {
      id: "act:games",
      label: showGames ? (
        <Trans>隐藏小游戏区</Trans>
      ) : (
        <Trans>显示小游戏区</Trans>
      ),
      keywords: "games leisure 小游戏 显示 隐藏",
      group: t`快捷操作`,
      icon: <Gamepad2 className="size-4" />,
      run: () => setShowGames(!showGames),
    },
    ...colorThemes.map(({ value }) => {
      const themeMeta: Record<
        ColorTheme,
        { label: ReactNode; keywords: string }
      > = {
        default: {
          label: <Trans>主题：默认 Graphite</Trans>,
          keywords: "theme palette color graphite default 主题 配色 默认 石墨",
        },
        paper: {
          label: <Trans>主题：暖纸 Paper</Trans>,
          keywords: "theme palette color paper warm 主题 配色 暖纸",
        },
        nordic: {
          label: <Trans>主题：峡湾 Nordic</Trans>,
          keywords: "theme palette color nordic cyan slate 主题 配色 峡湾",
        },
        contrast: {
          label: <Trans>主题：高对比</Trans>,
          keywords: "theme palette color contrast high a11y 主题 配色 高对比",
        },
      };
      return {
        id: `act:palette:${value}`,
        label: themeMeta[value].label,
        keywords: themeMeta[value].keywords,
        group: t`快捷操作`,
        icon: <Palette className="size-4" />,
        run: () => setColorTheme(resolveColorTheme(value)),
      };
    }),
  ];

  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? items.filter((item) => {
        const text =
          typeof item.label === "string"
            ? `${item.label} ${item.keywords} ${item.group}`
            : `${item.keywords} ${item.group}`;
        return text.toLowerCase().includes(normalized);
      })
    : items;

  const clampedIndex =
    filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  function execute(item: CommandItem) {
    setOpen(false);
    item.run();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 md:max-w-lg"
      >
        <DialogTitle className="sr-only">
          <Trans>全局命令面板</Trans>
        </DialogTitle>
        <DialogDescription className="sr-only">
          <Trans>搜索并跳转模块、主机、设置或执行快捷操作</Trans>
        </DialogDescription>
        <div className="border-border flex items-center gap-2.5 border-b px-3.5 py-2.5">
          <Search
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          <input
            ref={inputRef}
            value={query}
            data-slot="input"
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.key === "Process") {
                return;
              }
              if (event.key === "ArrowDown" && filtered.length > 0) {
                event.preventDefault();
                setActiveIndex((clampedIndex + 1) % filtered.length);
              } else if (event.key === "ArrowUp" && filtered.length > 0) {
                event.preventDefault();
                setActiveIndex(
                  (clampedIndex - 1 + filtered.length) % filtered.length,
                );
              } else if (event.key === "Enter" && filtered[clampedIndex]) {
                event.preventDefault();
                execute(filtered[clampedIndex]);
              }
            }}
            placeholder={t`搜索模块、SSH 主机、设置或快捷操作…`}
            className="placeholder:text-muted-foreground/75 min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm"
          />
          <kbd className="text-muted-foreground/75 hidden font-mono text-[11px] sm:inline">
            ESC
          </kbd>
        </div>
        <div
          role="listbox"
          aria-label={t`命令结果`}
          className="max-h-80 overflow-y-auto p-1.5"
        >
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-xs">
              <span className="text-muted-foreground">
                <Trans>无匹配结果</Trans>
              </span>
              {query.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveIndex(0);
                  }}
                  className="text-primary cursor-pointer text-xs hover:underline"
                >
                  <Trans>清除搜索</Trans>
                </button>
              ) : null}
            </div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === clampedIndex}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => execute(item)}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                  index === clampedIndex
                    ? "bg-accent-soft text-foreground"
                    : "text-foreground/90 hover:bg-accent",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="text-muted-foreground shrink-0">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-muted-foreground/80 shrink-0 text-[11px]">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
