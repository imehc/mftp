import "./settings-material.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  ArrowLeft,
  Bot,
  Database,
  Info,
  Languages,
  LayoutGrid,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { m } from "motion/react";
import { type ReactNode, useState } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { SplitWorkbench } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { SidebarDivider } from "~/components/workbench/SidebarDivider";
import AboutPanel from "~/features/about/AboutPanel";
import AiConfigurationSettings from "~/features/ai-configuration/AiConfigurationSettings";
import AiWorkspaceMenu from "~/features/ai-configuration/AiWorkspaceMenu";
import { McpSettingsPanel } from "~/features/mcp/integration";
import McpStatusBadge from "~/features/mcp/McpStatusEntry";
import { MusicSettingsGroup } from "~/features/music/MusicMiniPlayerSetting";
import { BackLink } from "~/features/navigation/BackLink";
import { poetryReadingLink } from "~/features/poetry/reading-navigation";
import type { PoetryReadingView } from "~/features/poetry/reading-view";
import {
  DesktopAutostartSettings,
  DesktopStartupSettings,
} from "~/features/settings/DesktopSettings";
import TranslationSettings from "~/features/translation/TranslationSettings";
import { UpdateSettingsEntry } from "~/features/updater/integration";
import { INDICATOR_SPRING } from "~/lib/motion";
import {
  isDesktopPlatform,
  selectionTranslationSupportedPlatform,
} from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import AppearanceSettings from "./AppearanceSettings";
import BackupPage from "./backup/BackupPage";
import FeatureEntrySettings from "./FeatureEntrySettings";
import type { SettingsPanelId } from "./panels";
import { SettingsGroup } from "./SettingsEntry";
import { SettingsMaterialBoundary } from "./SettingsMaterialBoundary";
import SettingsOverview from "./SettingsOverview";
import SettingsScrollArea from "./SettingsScrollArea";
import TransferSetting from "./TransferSetting";

type SettingsSectionId = "general" | SettingsPanelId;

function SettingsPage({ returnContext }: SettingsPageProps) {
  const desktop = useDesktopLayout();
  const section =
    returnContext?.panel ?? (returnContext?.returnUid ? "ai" : "general");
  return (
    <SettingsMaterialBoundary
      generation={`${section}:${desktop ? "desktop" : "mobile"}`}
    >
      <SettingsPageContent returnContext={returnContext} />
    </SettingsMaterialBoundary>
  );
}

type SettingsPageProps = {
  returnContext?: {
    panel?: SettingsPanelId;
    returnUid?: string;
    returnQ?: string;
    returnView?: PoetryReadingView;
    returnPage?: "library" | "detail";
  };
};

function SettingsPageContent({ returnContext }: SettingsPageProps) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const desktop = useDesktopLayout();
  const liquid = useLiquidMaterialEffects();
  const [navCollapsed, setNavCollapsed] = useState(false);
  const showMcp = isDesktopPlatform();
  const [mcpHeaderTarget, setMcpHeaderTarget] = useState<HTMLDivElement | null>(
    null,
  );

  const activeSection: SettingsSectionId =
    returnContext?.panel === "data"
      ? "data"
      : returnContext?.panel === "about"
        ? "about"
        : returnContext?.panel === "translation"
          ? "translation"
          : returnContext?.panel === "mcp" && showMcp
            ? "mcp"
            : returnContext?.panel === "features"
              ? "features"
              : returnContext?.panel === "ai" || !!returnContext?.returnUid
                ? "ai"
                : "general";

  // 移动端数据备份保持完整独立页体验；桌面端直接嵌入右侧保留设置二级侧栏。
  if (!desktop && activeSection === "data") return <BackupPage />;

  const showSelection = selectionTranslationSupportedPlatform();
  const sectionTitles: Record<SettingsSectionId, string> = {
    general: desktop ? t`通用与外观` : t`设置`,
    ai: t`AI 服务`,
    translation: showSelection ? t`翻译与划词` : t`翻译`,
    mcp: t`MCP 服务`,
    features: t`功能入口`,
    data: t`导入与导出`,
    about: t`关于与存储`,
  };

  function selectSection(section: SettingsSectionId) {
    if (section === "general") {
      void navigate({ to: "/settings", search: {} });
      return;
    }
    void navigate({ to: "/settings", search: { panel: section } });
  }

  const navGroups: Array<{
    label: ReactNode;
    items: Array<{
      id: SettingsSectionId;
      label: string;
      icon: ReactNode;
    }>;
  }> = [
    {
      label: <Trans>偏好</Trans>,
      items: [
        {
          id: "general",
          label: t`通用与外观`,
          icon: <SlidersHorizontal className="size-4 shrink-0" />,
        },
        {
          id: "features",
          label: t`功能入口`,
          icon: <LayoutGrid className="size-4 shrink-0" />,
        },
      ],
    },
    {
      label: <Trans>服务与能力</Trans>,
      items: [
        {
          id: "ai",
          label: t`AI 服务`,
          icon: <Sparkles className="size-4 shrink-0" />,
        },
        {
          id: "translation",
          label: showSelection ? t`翻译与划词` : t`翻译`,
          icon: <Languages className="size-4 shrink-0" />,
        },
        ...(showMcp
          ? [
              {
                id: "mcp" as const,
                label: t`MCP 服务`,
                icon: <Bot className="size-4 shrink-0" />,
              },
            ]
          : []),
      ],
    },
    {
      label: <Trans>数据与系统</Trans>,
      items: [
        {
          id: "data",
          label: t`导入与导出`,
          icon: <Database className="size-4 shrink-0" />,
        },
        {
          id: "about",
          label: t`关于与存储`,
          icon: <Info className="size-4 shrink-0" />,
        },
      ],
    },
  ];

  const poetryBackButton = returnContext?.returnUid ? (
    <Button
      variant="outline"
      size={desktop && navCollapsed ? "icon-sm" : "sm"}
      asChild
    >
      <BackLink
        {...poetryReadingLink({
          page: returnContext.returnPage ?? "detail",
          uid: returnContext.returnUid,
          q: returnContext.returnQ,
          view: returnContext.returnView,
        })}
        aria-label={t`返回诗词`}
        title={t`返回诗词`}
      >
        {desktop && navCollapsed ? <ArrowLeft /> : t`返回诗词`}
      </BackLink>
    </Button>
  ) : null;

  // AI 编辑器保持在同一棵组件树，窗口跨断点时保留表单和非受控密钥输入。
  if (!desktop && activeSection !== "ai") {
    const isDetail = activeSection !== "general";
    if (activeSection === "about") {
      return (
        <main
          data-settings-scroll-shell=""
          data-bottom-inset="scroll"
          className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
        >
          <AboutPanel />
        </main>
      );
    }
    return (
      <main
        data-settings-scroll-shell=""
        data-bottom-inset="scroll"
        className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
      >
        <ToolPageHeader
          liquidToolbar
          showHome={false}
          title={sectionTitles[activeSection]}
          leading={
            isDetail ? (
              <Button variant="ghost" size="icon-sm" asChild>
                <BackLink to="/settings" search={{}} aria-label={t`返回设置`}>
                  <ArrowLeft />
                </BackLink>
              </Button>
            ) : undefined
          }
          trailing={
            activeSection === "mcp" || poetryBackButton ? (
              <div className="flex items-center gap-1">
                {activeSection === "mcp" ? (
                  <div
                    ref={setMcpHeaderTarget}
                    className="flex items-center empty:hidden"
                  />
                ) : null}
                {poetryBackButton}
              </div>
            ) : undefined
          }
        />
        {activeSection === "translation" ? (
          <SettingsScrollArea bottomInset="scroll">
            <TranslationSettings />
          </SettingsScrollArea>
        ) : activeSection === "mcp" ? (
          <McpSettingsPanel headerActionsTarget={mcpHeaderTarget} />
        ) : activeSection === "features" ? (
          <SettingsScrollArea bottomInset="scroll">
            <FeatureEntrySettings />
          </SettingsScrollArea>
        ) : (
          <SettingsScrollArea bottomInset="scroll">
            <SettingsOverview onAi={() => selectSection("ai")} />
          </SettingsScrollArea>
        )}
      </main>
    );
  }

  return (
    <main
      data-settings-scroll-shell=""
      data-settings-page={desktop ? "" : undefined}
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        liquidToolbar
        showHome={false}
        desktopMode="title-only"
        title={sectionTitles[activeSection]}
        leading={
          !desktop ? (
            <Button variant="ghost" size="icon-sm" asChild>
              <BackLink to="/settings" search={{}} aria-label={t`返回设置`}>
                <ArrowLeft />
              </BackLink>
            </Button>
          ) : undefined
        }
        trailing={
          activeSection === "ai" ||
          activeSection === "mcp" ||
          poetryBackButton ? (
            <div className="flex items-center gap-1.5">
              {activeSection === "ai" ? <AiWorkspaceMenu /> : null}
              {activeSection === "mcp" ? (
                <div
                  ref={setMcpHeaderTarget}
                  className="flex items-center empty:hidden"
                />
              ) : null}
              {poetryBackButton}
            </div>
          ) : undefined
        }
      />
      <SplitWorkbench
        mobileView="detail"
        masterWidth="sm"
        masterClassName={cn(
          "bg-canvas/45 relative",
          navCollapsed ? "md:w-14" : "md:w-48",
        )}
        master={
          <>
            <SidebarDivider
              collapsed={navCollapsed}
              onToggle={() => setNavCollapsed(!navCollapsed)}
              label={navCollapsed ? t`展开设置侧栏` : t`收起设置侧栏`}
            />
            <nav
              data-settings-navigation=""
              aria-label={t`设置分类`}
              className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-x-hidden overflow-y-auto px-2 py-3 select-none"
            >
              {navGroups.map((group, index) => (
                <div key={index} className="flex shrink-0 flex-col gap-0.5">
                  <span
                    className={cn(
                      "text-muted-foreground/80 px-2 pb-1 text-[11px] font-medium",
                      navCollapsed && "sr-only",
                    )}
                  >
                    {group.label}
                  </span>
                  {navCollapsed && index > 0 ? (
                    <div aria-hidden className="bg-border mx-1.5 mb-2 h-px" />
                  ) : null}
                  {group.items.map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-material-navigation-item=""
                        onClick={() => selectSection(item.id)}
                        aria-current={active ? "page" : undefined}
                        aria-label={navCollapsed ? item.label : undefined}
                        title={navCollapsed ? item.label : undefined}
                        data-material-control={
                          liquid && active ? "" : undefined
                        }
                        className={cn(
                          "hover:bg-accent hover:text-foreground focus-visible:ring-ring relative flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] transition-colors outline-none focus-visible:ring-2 pointer-coarse:min-h-11",
                          active
                            ? "bg-accent text-foreground font-medium"
                            : "text-muted-foreground",
                          navCollapsed && "justify-center px-0",
                        )}
                      >
                        {liquid && active ? (
                          <MaterialLayer variant="selection" />
                        ) : null}
                        {active ? (
                          <m.span
                            data-material-navigation-indicator=""
                            layoutId="settings-nav-active-bar"
                            transition={INDICATOR_SPRING}
                            aria-hidden
                            className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full"
                          />
                        ) : null}
                        <span
                          className={cn(
                            "relative flex shrink-0 items-center",
                            active && "text-primary",
                          )}
                        >
                          {item.icon}
                          {navCollapsed && item.id === "mcp" ? (
                            <McpStatusBadge variant="overlay" />
                          ) : null}
                        </span>
                        {!navCollapsed ? (
                          <>
                            <span className="truncate">{item.label}</span>
                            {item.id === "mcp" ? <McpStatusBadge /> : null}
                          </>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))}
              {desktop &&
              (activeSection === "ai" ||
                activeSection === "mcp" ||
                poetryBackButton) ? (
                <div
                  data-settings-actions=""
                  data-liquid-toolbar=""
                  className="flex shrink-0 flex-wrap items-center justify-center gap-1"
                >
                  {activeSection === "ai" ? <AiWorkspaceMenu /> : null}
                  {activeSection === "mcp" ? (
                    <div
                      ref={setMcpHeaderTarget}
                      className={cn(
                        "flex items-center empty:hidden",
                        navCollapsed && "[&>*]:flex-col",
                      )}
                    />
                  ) : null}
                  {poetryBackButton}
                </div>
              ) : null}
            </nav>
          </>
        }
        detail={
          activeSection === "data" ? (
            <BackupPage embedded />
          ) : activeSection === "about" ? (
            <AboutPanel embedded />
          ) : activeSection === "ai" ? (
            <AiConfigurationSettings />
          ) : activeSection === "mcp" ? (
            <McpSettingsPanel headerActionsTarget={mcpHeaderTarget} />
          ) : activeSection === "translation" ? (
            <SettingsScrollArea bottomInset="scroll">
              <div className="mx-auto w-full max-w-2xl">
                <TranslationSettings />
              </div>
            </SettingsScrollArea>
          ) : activeSection === "features" ? (
            <SettingsScrollArea bottomInset="scroll">
              <div className="mx-auto w-full max-w-2xl">
                <FeatureEntrySettings />
              </div>
            </SettingsScrollArea>
          ) : (
            <SettingsScrollArea bottomInset="scroll">
              <div
                data-settings-general=""
                className="mx-auto flex w-full max-w-2xl flex-col gap-5"
              >
                <AppearanceSettings />
                <SettingsGroup title={t`启动与系统`}>
                  <DesktopStartupSettings />
                  <DesktopAutostartSettings />
                  <UpdateSettingsEntry />
                </SettingsGroup>
                <SettingsGroup title={t`传输`}>
                  <TransferSetting />
                </SettingsGroup>
                <MusicSettingsGroup />
              </div>
            </SettingsScrollArea>
          )
        }
      />
    </main>
  );
}

export default withLiquidPage(SettingsPage);
