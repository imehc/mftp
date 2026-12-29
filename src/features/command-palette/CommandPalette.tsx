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
  Layers,
  Moon,
  Palette,
  PanelLeft,
  Search,
  Server,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  availableHomeEntries,
  currentHomePlatform,
  isHomeEntryVisible,
} from "~/features/home/entries";
import {
  materialOptions,
  themeOptions,
} from "~/features/settings/appearance-options";
import { colorThemes } from "~/lib/color-theme";
import { materials } from "~/lib/material-theme";
import {
  moduleAvailableOn,
  type ModuleId,
  moduleMetadata,
} from "~/lib/module-metadata";
import {
  isMobilePlatform,
  selectionTranslationSupportedPlatform,
} from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useHostsStore } from "~/store/hosts";
import { useSessionsStore } from "~/store/sessions";
import { useSettingsStore } from "~/store/settings";

import { useCommandPaletteStore } from "./store";

/** 为各模块与小游戏补充中英文搜索词与常用别名，确保 ⌘K 在中英文下均可直搜。 */
const MODULE_SEARCH_KEYWORDS: Record<ModuleId, string> = {
  "ssh-sftp":
    "ssh sftp terminal shell remote server 终端 远程 文件 传输 服务器",
  "lan-transfer": "lan transfer share wifi local network 局域网 传输 共享 文件",
  crypto: "crypto encode decode base64 hash sha jwt 加解密 编码 解码 摘要 哈希",
  "media-compress":
    "media compress image video resize 媒体 处理 压缩 图片 视频 缩放 尺寸",
  formatter: "formatter json format validate beautify 格式化 校验 美化",
  translation: "translation translate offline ocr 翻译 离线 划词",
  vault: "vault password account credentials 密码本 账号 凭据 密码",
  todo: "todo task plan reminder checklist 待办 事项 任务 清单 计划",
  "agent-sessions":
    "agent sessions claude codex opencode history ai 会话 对话 历史",
  mcp: "mcp agent server token model context protocol 本机 服务",
  library: "library poetry poem chinese tang song 古诗词 文库 诗词 古诗",
  music: "music audio song playlist lyrics bilibili 音乐 歌曲 播放 歌单 歌词",
  billiards: "billiards pool snooker 8ball 9ball 台球 斯诺克 桌球",
  gomoku: "gomoku five in a row gobang 五子棋 棋类",
  reversi: "reversi othello 黑白棋 翻转棋 棋类",
  go: "go weiqi baduk 围棋 棋类",
  xiangqi: "xiangqi chinese chess 中国象棋 象棋 棋类",
  chess: "chess international chess 国际象棋 西洋棋 棋类",
  junqi: "junqi military chess luzhanqi 陆战棋 军棋 棋类",
  "magic-cube": "magic cube rubik 3d puzzle 魔方 谜题",
  "sliding-puzzle":
    "sliding puzzle 15 puzzle numbers 数字华容道 华容道 拼图 谜题",
};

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
  const { t, i18n } = useLingui();
  const navigate = useNavigate();
  const open = useCommandPaletteStore((state) => state.open);
  const setOpen = useCommandPaletteStore((state) => state.setOpen);
  const { resolvedTheme, setTheme } = useTheme();
  const navCollapsed = useSettingsStore((state) => state.navCollapsed);
  const setNavCollapsed = useSettingsStore((state) => state.setNavCollapsed);
  const showGames = useSettingsStore((state) => state.showGames);
  const setShowGames = useSettingsStore((state) => state.setShowGames);
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const homeEntryVisibility = useSettingsStore(
    (state) => state.homeEntryVisibility,
  );
  const setMaterial = useSettingsStore((state) => state.setMaterial);
  const setColorTheme = useSettingsStore((state) => state.setColorTheme);
  const desktop = useDesktopLayout();
  const hosts = useHostsStore((state) => state.hosts);
  const openSession = useSessionsStore((state) => state.openSession);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  const keyboardNavigatingRef = useRef(false);

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      // 无论点击按钮还是快捷键打开，都重置上次搜索词与焦点项。
      setQuery("");
      setActiveIndex(0);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setQuery("");
      setActiveIndex(0);
    }
    setOpen(nextOpen);
  }

  useEffect(() => {
    if (!open) return;
    // 不在打开全局搜索时主动读取主机列表，避免触发系统钥匙串/密钥库授权弹窗；
    // 仅在用户进入 SSH/SFTP 模块后，直接复用内存中已加载的主机条目。
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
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
      .filter((entry) =>
        isHomeEntryVisible(entry, {
          showGames,
          hiddenCategories,
          visibility: homeEntryVisibility,
        }),
      )
      .map((entry) => {
        const Icon = entry.icon;
        return {
          id: `mod:${entry.id}`,
          label: entry.title,
          keywords: `${entry.id} ${entry.category} ${MODULE_SEARCH_KEYWORDS[entry.id] ?? ""}`,
          group: entry.category === "games" ? t`小游戏` : t`模块`,
          icon: <Icon className="size-4" />,
          run: () => void navigate(entry.link),
        };
      }),
    ...(hasMcp
      ? [
          {
            id: "mod:mcp",
            label: <Trans>MCP 服务</Trans>,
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
      label: selectionTranslationSupportedPlatform() ? (
        <Trans>翻译与划词设置</Trans>
      ) : (
        <Trans>翻译设置</Trans>
      ),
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
    ...(desktop
      ? [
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
        ]
      : []),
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
    ...colorThemes.map(({ value }) => ({
      id: `act:palette:${value}`,
      label: i18n._(themeOptions[value].command),
      keywords: themeOptions[value].keywords,
      group: t`快捷操作`,
      icon: <Palette className="size-4" />,
      run: () => {
        restoreFocus.current = true;
        setColorTheme(value);
      },
    })),
    ...materials.map((value) => ({
      id: `act:material:${value}`,
      label: i18n._(materialOptions[value].command),
      keywords: materialOptions[value].keywords,
      group: t`快捷操作`,
      icon: <Layers className="size-4" />,
      run: () => {
        restoreFocus.current = true;
        setMaterial(value);
      },
    })),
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
  const activeItemId = filtered[clampedIndex]?.id ?? null;

  useEffect(() => {
    if (!open || !activeItemId || !keyboardNavigatingRef.current) return;
    keyboardNavigatingRef.current = false;
    listRef.current
      ?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [open, activeItemId]);

  function execute(item: CommandItem) {
    setOpen(false);
    item.run();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        origin="center"
        focusMode
        onOpenAutoFocus={() => {
          const active = document.activeElement;
          previousFocus.current =
            active instanceof HTMLElement && active !== document.body
              ? active
              : null;
          restoreFocus.current = false;
        }}
        onCloseAutoFocus={(event) => {
          // 面板退场时若用户已移至其他控件，不抢回焦点。
          const target = previousFocus.current;
          if (!restoreFocus.current || !target?.isConnected) return;
          event.preventDefault();
          if (useCommandPaletteStore.getState().open) return;
          const active = document.activeElement;
          if (
            active === document.body ||
            (event.target instanceof HTMLElement &&
              event.target.contains(active))
          ) {
            target.focus({ preventScroll: true });
          }
        }}
        className="flex max-h-full flex-col gap-0 overflow-hidden p-0 max-md:self-start md:max-w-lg"
      >
        <DialogTitle className="sr-only">
          <Trans>全局命令面板</Trans>
        </DialogTitle>
        <DialogDescription className="sr-only">
          <Trans>搜索并跳转模块、主机、设置或执行快捷操作</Trans>
        </DialogDescription>
        <div className="border-border flex shrink-0 items-center gap-2 border-b px-3 py-1.5 md:gap-2.5 md:px-3.5 md:py-2.5">
          <Search
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={open}
            aria-controls="command-palette-listbox"
            aria-activedescendant={
              filtered[clampedIndex]
                ? `command-palette-option-${clampedIndex}`
                : undefined
            }
            aria-label={t`搜索命令`}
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
                keyboardNavigatingRef.current = true;
                setActiveIndex((clampedIndex + 1) % filtered.length);
              } else if (event.key === "ArrowUp" && filtered.length > 0) {
                event.preventDefault();
                keyboardNavigatingRef.current = true;
                setActiveIndex(
                  (clampedIndex - 1 + filtered.length) % filtered.length,
                );
              } else if (event.key === "Enter" && filtered[clampedIndex]) {
                event.preventDefault();
                execute(filtered[clampedIndex]);
              }
            }}
            placeholder={t`搜索模块、SSH 主机、设置或快捷操作…`}
            className="placeholder:text-muted-foreground/75 min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t`清除搜索`}
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
            >
              <X aria-hidden />
            </Button>
          ) : null}
          {!desktop || isMobilePlatform() ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground shrink-0"
              onClick={() => setOpen(false)}
            >
              <Trans>取消</Trans>
            </Button>
          ) : (
            <kbd className="text-muted-foreground/75 font-mono text-[11px]">
              ESC
            </kbd>
          )}
        </div>
        <div
          id="command-palette-listbox"
          ref={listRef}
          role="listbox"
          aria-label={t`命令结果`}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 md:max-h-80"
        >
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-xs">
              <span className="text-muted-foreground">
                <Trans>无匹配结果</Trans>
              </span>
              {query.trim() ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setActiveIndex(0);
                    inputRef.current?.focus();
                  }}
                >
                  <Trans>清除搜索</Trans>
                </Button>
              ) : null}
            </div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                id={`command-palette-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === clampedIndex}
                onMouseEnter={() => {
                  if (!desktop) return;
                  keyboardNavigatingRef.current = false;
                  setActiveIndex(index);
                }}
                onClick={() => execute(item)}
                className={cn(
                  "active:bg-accent-soft flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors [-webkit-tap-highlight-color:transparent] motion-reduce:transition-none md:min-h-0 md:rounded-md md:px-2.5",
                  desktop && index === clampedIndex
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
