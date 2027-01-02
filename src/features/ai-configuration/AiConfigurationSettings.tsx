import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  CircleCheck,
  Ellipsis,
  Pencil,
  PlugZap,
  Plus,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { m } from "motion/react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import SettingsControl from "~/features/settings/SettingsControl";
import { SettingsGroup } from "~/features/settings/SettingsEntry";
import SettingsScrollArea from "~/features/settings/SettingsScrollArea";
import { describeError } from "~/lib/errors";
import { INDICATOR_SPRING } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import AiDeleteDialog from "./AiDeleteDialog";
import AiEditorDialog from "./AiEditorDialog";
import { useAiConfigurationPanel } from "./hooks/use-ai-configuration-panel";
import { protocolLabels } from "./protocol-labels";
import ProviderDetails from "./ProviderDetails";
import { AI_LIMITS } from "./types";

/**
 * AI 服务设置页：
 * 与“通用与外观”“功能入口”共享统一的 max-w-2xl + SettingsGroup 单列节奏，
 * 消除桌面端第三层侧边栏挤压，点击服务商行即切换下方模型与密钥管理。
 */
export default function AiConfigurationSettings() {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const {
    view,
    loading,
    busy,
    error,
    refresh,
    provider,
    active,
    setSelectedId,
    tab,
    setTab,
    editor,
    setEditor,
    deleting,
    setDeleting,
    edit,
    remove,
    test,
    testing,
    activate,
    select,
    streaming,
    saved,
  } = useAiConfigurationPanel();
  const wide = useDesktopLayout();
  const activeModelId = active?.models.find(
    (model) => model.id === active.currentModelId,
  )?.modelId;

  return (
    <SettingsScrollArea bottomInset="scroll" horizontalScroll={false}>
      <div
        data-settings-ai=""
        className="mx-auto flex w-full max-w-2xl flex-col gap-5"
        aria-busy={busy || loading}
      >
        <SettingsGroup title={t`常规`}>
          <SettingsControl
            id="ai-active-summary"
            icon={Sparkles}
            title={t`当前生效服务`}
            description={
              active
                ? activeModelId
                  ? `${active.name} · ${activeModelId}`
                  : active.name
                : t`尚未启用任何服务地址`
            }
            compact
          >
            {active ? (
              <span
                data-settings-ai-status=""
                className="bg-accent-soft text-primary inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium"
              >
                <span
                  aria-hidden
                  className="bg-success size-1.5 rounded-full"
                />
                <Trans>生效中</Trans>
              </span>
            ) : (
              <span className="text-muted-foreground text-xs">
                <Trans>未启用</Trans>
              </span>
            )}
          </SettingsControl>
          <SettingsControl
            id="ai-global-streaming"
            icon={Zap}
            title={<Trans>流式输出</Trans>}
            description={t`生成时实时逐字展示内容`}
            compact
          >
            <Switch
              id="ai-global-streaming"
              checked={view?.streamingEnabled ?? true}
              disabled={!view || busy}
              onCheckedChange={streaming}
            />
          </SettingsControl>
        </SettingsGroup>

        {error && view && !editor && !deleting ? (
          <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
        ) : null}

        {!view ? (
          loading ? (
            <StateView kind="loading" title={<Trans>加载中…</Trans>} />
          ) : (
            <StateView
              kind="error"
              title={<Trans>读取配置失败</Trans>}
              description={error ? describeError(error, t) : undefined}
              action={
                <Button variant="soft" size="sm" onClick={() => void refresh()}>
                  <Trans>重试</Trans>
                </Button>
              }
            />
          )
        ) : (
          <>
            <SettingsGroup
              title={t`服务地址`}
              description={`${view.providers.length} / ${AI_LIMITS.providers}`}
              action={
                <Button
                  variant="soft"
                  size="xs"
                  disabled={
                    busy || view.providers.length >= AI_LIMITS.providers
                  }
                  onClick={() => edit({ kind: "provider" })}
                >
                  <Plus data-icon="inline-start" />
                  <Trans>添加地址</Trans>
                </Button>
              }
            >
              {view.providers.length === 0 ? (
                <StateView
                  kind="empty"
                  icon={<Sparkles className="size-4" />}
                  title={
                    <Trans comment="AI 配置页无服务地址时的空状态标题">
                      暂无服务地址
                    </Trans>
                  }
                  description={t`添加服务商后，可在古诗词译文等 AI 能力中使用`}
                  action={
                    <Button
                      variant="soft"
                      size="sm"
                      disabled={busy}
                      onClick={() => edit({ kind: "provider" })}
                    >
                      <Plus data-icon="inline-start" />
                      <Trans>添加地址</Trans>
                    </Button>
                  }
                />
              ) : (
                view.providers.map((item) => {
                  const selected = provider?.id === item.id;
                  const isActive = view.activeProviderId === item.id;
                  const currentKey = item.keys.find(
                    (k) => k.id === item.currentKeyId,
                  );
                  const currentModel = item.models.find(
                    (m) => m.id === item.currentModelId,
                  );
                  const canTest =
                    !busy &&
                    !item.requiresAddressRepair &&
                    currentKey?.state === "savedUnverified" &&
                    !!currentModel;
                  return (
                    <div
                      key={item.id}
                      data-settings-row=""
                      data-settings-ai-provider=""
                      data-selected={selected ? "true" : undefined}
                      className={cn(
                        "group/provider relative flex min-h-14 items-center gap-3 px-3.5 py-2.5 transition-colors",
                        selected ? "bg-accent/70" : "hover:bg-accent/40",
                      )}
                    >
                      {liquid && selected ? (
                        <MaterialLayer
                          variant="selection"
                          interactive={false}
                        />
                      ) : null}
                      {selected ? (
                        <m.span
                          data-settings-ai-indicator=""
                          layoutId="ai-provider-active-bar"
                          transition={INDICATOR_SPRING}
                          aria-hidden
                          className="bg-primary pointer-events-none absolute top-2 bottom-2 left-0 w-0.5 rounded-r-full"
                        />
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={selected}
                        onClick={() => setSelectedId(item.id)}
                        className="min-w-0 flex-1 cursor-pointer text-left outline-none"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {item.name}
                          </span>
                          <span className="text-muted-foreground shrink-0 text-[11px]">
                            {t(protocolLabels[item.protocol])}
                          </span>
                          {isActive ? (
                            <span
                              data-settings-ai-status=""
                              className="bg-accent-soft text-primary inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
                            >
                              <span
                                aria-hidden
                                className="bg-success size-1.5 rounded-full"
                              />
                              <Trans>当前</Trans>
                            </span>
                          ) : null}
                        </div>
                        <div
                          className="app-description mt-0.5 truncate font-mono"
                          title={item.baseUrl}
                        >
                          {item.baseUrl}
                        </div>
                      </button>

                      <ActionGroup
                        material={wide}
                        aria-label={t`服务地址操作`}
                        className="gap-1"
                      >
                        {!isActive ? (
                          <ActionGroupItem
                            variant="ghost"
                            size="icon-xs"
                            disabled={busy || item.requiresAddressRepair}
                            aria-label={t`启用`}
                            title={t`启用`}
                            onClick={() => {
                              setSelectedId(item.id);
                              activate(item.id);
                            }}
                          >
                            <CircleCheck className="text-success" />
                          </ActionGroupItem>
                        ) : null}
                        {wide ? (
                          <>
                            {selected ? (
                              <ActionGroupItem
                                variant="ghost"
                                size="icon-xs"
                                disabled={!canTest || testing}
                                aria-label={t`测试服务`}
                                title={t`测试服务`}
                                onClick={() => void test()}
                              >
                                {testing ? (
                                  <Spinner className="size-3.5" />
                                ) : (
                                  <PlugZap />
                                )}
                              </ActionGroupItem>
                            ) : null}
                            <ActionGroupItem
                              variant="ghost"
                              size="icon-xs"
                              disabled={busy}
                              aria-label={t`编辑地址`}
                              title={t`编辑地址`}
                              onClick={() =>
                                edit({ kind: "provider", provider: item })
                              }
                            >
                              <Pencil />
                            </ActionGroupItem>
                            <ActionGroupItem
                              variant="ghost"
                              size="icon-xs"
                              disabled={busy}
                              aria-label={t`删除服务地址`}
                              title={t`删除服务地址`}
                              destructive
                              onClick={() =>
                                remove({ kind: "provider", provider: item })
                              }
                            >
                              <Trash2 />
                            </ActionGroupItem>
                          </>
                        ) : (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                disabled={busy}
                                aria-label={t`更多操作`}
                                title={t`更多操作`}
                              >
                                <Ellipsis />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {selected ? (
                                <DropdownMenuItem
                                  disabled={!canTest || testing}
                                  onSelect={() => void test()}
                                >
                                  {testing ? (
                                    <Spinner className="size-3.5" />
                                  ) : (
                                    <PlugZap />
                                  )}
                                  <Trans>测试服务</Trans>
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuItem
                                onSelect={() =>
                                  edit({ kind: "provider", provider: item })
                                }
                              >
                                <Pencil />
                                <Trans>编辑地址</Trans>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() =>
                                  remove({ kind: "provider", provider: item })
                                }
                              >
                                <Trash2 />
                                <Trans>删除服务地址</Trans>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </ActionGroup>
                    </div>
                  );
                })
              )}
            </SettingsGroup>

            {provider ? (
              <ProviderDetails
                provider={provider}
                busy={busy}
                wide={wide}
                tab={tab}
                onTab={setTab}
                onEdit={edit}
                onDelete={remove}
                onSelect={select}
              />
            ) : null}
          </>
        )}

        {editor && view ? (
          <AiEditorDialog
            key={`${editor.kind}:${editor.provider?.id ?? "new"}:${editor.kind === "provider" ? "provider" : (editor.item?.id ?? "new")}`}
            target={editor}
            onLocate={edit}
            onClose={() => setEditor(null)}
            onSaved={saved}
          />
        ) : null}
        {deleting && view ? (
          <AiDeleteDialog
            view={view}
            target={deleting}
            onClose={() => setDeleting(null)}
          />
        ) : null}
      </div>
    </SettingsScrollArea>
  );
}
