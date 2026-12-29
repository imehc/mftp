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
import type { ReactNode } from "react";

import AppPageContent from "~/components/AppPageContent";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { SplitWorkbench } from "~/components/workbench";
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
import SettingsOverview from "./SettingsOverview";
import TransferSetting from "./TransferSetting";

type SettingsSectionId = "general" | SettingsPanelId;

export default function SettingsPage({
  returnContext,
}: {
  returnContext?: {
    panel?: SettingsPanelId;
    returnUid?: string;
    returnQ?: string;
    returnView?: PoetryReadingView;
    returnPage?: "library" | "detail";
  };
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const desktop = useDesktopLayout();
  const liquid = useLiquidMaterialEffects();
  const showMcp = isDesktopPlatform();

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
      label: ReactNode;
      icon: ReactNode;
    }>;
  }> = [
    {
      label: <Trans>偏好</Trans>,
      items: [
        {
          id: "general",
          label: <Trans>通用与外观</Trans>,
          icon: <SlidersHorizontal className="size-4 shrink-0" />,
        },
        {
          id: "features",
          label: <Trans>功能入口</Trans>,
          icon: <LayoutGrid className="size-4 shrink-0" />,
        },
      ],
    },
    {
      label: <Trans>服务与能力</Trans>,
      items: [
        {
          id: "ai",
          label: <Trans>AI 服务</Trans>,
          icon: <Sparkles className="size-4 shrink-0" />,
        },
        {
          id: "translation",
          label: showSelection ? (
            <Trans>翻译与划词</Trans>
          ) : (
            <Trans>翻译</Trans>
          ),
          icon: <Languages className="size-4 shrink-0" />,
        },
        ...(showMcp
          ? [
              {
                id: "mcp" as const,
                label: <Trans>MCP 服务</Trans>,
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
          label: <Trans>导入与导出</Trans>,
          icon: <Database className="size-4 shrink-0" />,
        },
        {
          id: "about",
          label: <Trans>关于与存储</Trans>,
          icon: <Info className="size-4 shrink-0" />,
        },
      ],
    },
  ];

  const poetryBackButton = returnContext?.returnUid ? (
    <Button variant="outline" size="sm" asChild>
      <BackLink
        {...poetryReadingLink({
          page: returnContext.returnPage ?? "detail",
          uid: returnContext.returnUid,
          q: returnContext.returnQ,
          view: returnContext.returnView,
        })}
      >{t`返回诗词`}</BackLink>
    </Button>
  ) : null;

  if (!desktop) {
    const isDetail = activeSection !== "general";
    if (activeSection === "about") {
      return (
        <main
          data-bottom-inset="scroll"
          className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
        >
          <AboutPanel />
        </main>
      );
    }
    return (
      <main
        data-bottom-inset="scroll"
        className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
      >
        <ToolPageHeader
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
            activeSection === "ai" || poetryBackButton ? (
              <div className="flex items-center gap-1">
                {activeSection === "ai" ? <AiWorkspaceMenu /> : null}
                {poetryBackButton}
              </div>
            ) : undefined
          }
        />
        {activeSection === "translation" ? (
          <AppPageContent bottomInset="scroll">
            <TranslationSettings />
          </AppPageContent>
        ) : activeSection === "mcp" ? (
          <McpSettingsPanel />
        ) : activeSection === "ai" ? (
          <AiConfigurationSettings />
        ) : activeSection === "features" ? (
          <AppPageContent bottomInset="scroll">
            <FeatureEntrySettings />
          </AppPageContent>
        ) : (
          <AppPageContent bottomInset="scroll">
            <SettingsOverview onAi={() => selectSection("ai")} />
          </AppPageContent>
        )}
      </main>
    );
  }

  return (
    <main
      data-settings-page=""
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        showHome={false}
        title={sectionTitles[activeSection]}
        trailing={
          activeSection === "ai" || poetryBackButton ? (
            <div className="flex items-center gap-1.5">
              {activeSection === "ai" ? <AiWorkspaceMenu /> : null}
              {poetryBackButton}
            </div>
          ) : undefined
        }
      />
      <SplitWorkbench
        masterWidth="sm"
        masterClassName="md:w-48 bg-canvas/45"
        master={
          <nav
            data-settings-navigation=""
            aria-label={t`设置分类`}
            className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-2 py-3 select-none"
          >
            {navGroups.map((group, index) => (
              <div key={index} className="flex shrink-0 flex-col gap-0.5">
                <span className="text-muted-foreground/80 px-2 pb-1 text-[11px] font-medium">
                  {group.label}
                </span>
                {group.items.map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-material-navigation-item=""
                      onClick={() => selectSection(item.id)}
                      aria-current={active ? "page" : undefined}
                      data-material-control={liquid && active ? "" : undefined}
                      className={cn(
                        "hover:bg-accent hover:text-foreground focus-visible:ring-ring relative flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] transition-colors outline-none focus-visible:ring-2 pointer-coarse:min-h-11",
                        active
                          ? "bg-accent text-foreground font-medium"
                          : "text-muted-foreground",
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
                          "flex shrink-0 items-center",
                          active && "text-primary",
                        )}
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                      {item.id === "mcp" ? <McpStatusBadge /> : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        }
        detail={
          activeSection === "data" ? (
            <BackupPage embedded />
          ) : activeSection === "about" ? (
            <AboutPanel embedded />
          ) : activeSection === "ai" ? (
            <AiConfigurationSettings />
          ) : activeSection === "mcp" ? (
            <McpSettingsPanel />
          ) : activeSection === "translation" ? (
            <AppPageContent bottomInset="scroll">
              <div className="mx-auto w-full max-w-2xl">
                <TranslationSettings />
              </div>
            </AppPageContent>
          ) : activeSection === "features" ? (
            <AppPageContent bottomInset="scroll">
              <div className="mx-auto w-full max-w-2xl">
                <FeatureEntrySettings />
              </div>
            </AppPageContent>
          ) : (
            <AppPageContent bottomInset="scroll">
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
            </AppPageContent>
          )
        }
      />
    </main>
  );
}
