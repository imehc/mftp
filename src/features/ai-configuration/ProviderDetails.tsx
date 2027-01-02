import { Trans, useLingui } from "@lingui/react/macro";
import { Plus } from "lucide-react";

import type { AiProviderView } from "~/bindings";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { AnimatedHeight } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner } from "~/components/workbench";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

import RowActionsDesktop from "./RowActions.desktop";
import RowActionsMobile from "./RowActions.mobile";
import { AI_LIMITS, type AiDeleteTarget, type AiEditorTarget } from "./types";

interface Props {
  provider: AiProviderView;
  busy: boolean;
  wide: boolean;
  tab: string;
  onTab: (tab: string) => void;
  onEdit: (target: AiEditorTarget) => void;
  onDelete: (target: AiDeleteTarget) => void;
  onSelect: (keyId: string, modelId: string) => void;
}

/** 模型与密钥沿用设置分组和紧凑行；液态模式复用共享滑动页签。 */
export default function ProviderDetails({
  provider,
  busy,
  wide,
  tab,
  onTab,
  onEdit,
  onDelete,
  onSelect,
}: Props) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const RowActions = wide ? RowActionsDesktop : RowActionsMobile;
  const activeKind = tab === "keys" ? "keys" : "models";
  const providerName = provider.name;
  const currentCount =
    activeKind === "models" ? provider.models.length : provider.keys.length;

  return (
    <div className="flex flex-col gap-3">
      {provider.requiresAddressRepair ? (
        <InlineErrorBanner
          action={
            <Button
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={() => onEdit({ kind: "provider", provider })}
            >
              <Trans>编辑地址</Trans>
            </Button>
          }
        >
          <Trans comment="AI 服务地址处于需要修复的状态">
            服务地址需要修复。
          </Trans>
        </InlineErrorBanner>
      ) : null}

      <SettingsGroup
        title={t`${providerName} · 模型与密钥`}
        action={
          <Button
            variant="soft"
            size="xs"
            disabled={busy || currentCount >= AI_LIMITS[activeKind]}
            onClick={() =>
              onEdit(
                activeKind === "models"
                  ? { kind: "model", provider }
                  : { kind: "key", provider },
              )
            }
          >
            <Plus data-icon="inline-start" />
            {activeKind === "models" ? (
              <Trans>添加模型</Trans>
            ) : (
              <Trans>添加密钥</Trans>
            )}
          </Button>
        }
      >
        <Tabs value={activeKind} onValueChange={onTab} className="gap-0">
          <div className="border-border/70 border-b px-2 [[data-material=liquid]_&]:px-3.5 [[data-material=liquid]_&]:py-2">
            <TabsList
              aria-label={t`模型与密钥`}
              variant={liquid ? "default" : "line"}
              size={liquid ? "md" : undefined}
              className={liquid ? undefined : "h-9"}
            >
              <TabsTrigger value="models" className="gap-1.5 text-xs">
                <Trans>模型</Trans>
                <span className="text-muted-foreground tabular-nums">
                  {provider.models.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="keys" className="gap-1.5 text-xs">
                <Trans>密钥</Trans>
                <span className="text-muted-foreground tabular-nums">
                  {provider.keys.length}
                </span>
              </TabsTrigger>
            </TabsList>
          </div>

          <AnimatedHeight transitionKey={activeKind}>
            <TabsContent value="models" className="divide-border/70 divide-y">
              {provider.models.map((item) => {
                const current = provider.currentModelId === item.id;
                return (
                  <div
                    key={item.id}
                    data-settings-row=""
                    data-settings-ai-item=""
                    className="flex min-h-12 items-center gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="truncate font-mono text-sm"
                          title={item.modelId}
                        >
                          {item.modelId}
                        </span>
                        {current ? (
                          <span
                            data-settings-ai-status=""
                            className="bg-accent-soft text-primary shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium"
                          >
                            <Trans>当前</Trans>
                          </span>
                        ) : null}
                      </div>
                      {item.displayName ? (
                        <p className="app-description mt-0.5 truncate">
                          {item.displayName}
                        </p>
                      ) : null}
                    </div>
                    <RowActions
                      current={current}
                      disabled={busy}
                      canDelete={provider.models.length > 1}
                      onSelect={() =>
                        onSelect(provider.currentKeyId ?? "", item.id)
                      }
                      onEdit={() => onEdit({ kind: "model", provider, item })}
                      onDelete={() =>
                        onDelete({ kind: "model", provider, item })
                      }
                    />
                  </div>
                );
              })}
            </TabsContent>

            <TabsContent value="keys" className="divide-border/70 divide-y">
              {provider.keys.map((item) => {
                const current = provider.currentKeyId === item.id;
                return (
                  <div
                    key={item.id}
                    data-settings-row=""
                    data-settings-ai-item=""
                    className="flex min-h-12 items-center gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="truncate text-sm font-medium"
                          title={item.label}
                        >
                          {item.label}
                        </span>
                        {current ? (
                          <span
                            data-settings-ai-status=""
                            className="bg-accent-soft text-primary shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium"
                          >
                            <Trans>当前</Trans>
                          </span>
                        ) : null}
                      </div>
                      <p className="app-description mt-0.5">
                        {item.state === "savedUnverified" ? (
                          <Trans>已保存 · 未验证</Trans>
                        ) : (
                          <Trans>未保存密钥</Trans>
                        )}
                      </p>
                    </div>
                    <RowActions
                      current={current}
                      disabled={busy}
                      canDelete={provider.keys.length > 1}
                      onSelect={() =>
                        onSelect(item.id, provider.currentModelId ?? "")
                      }
                      onEdit={() => onEdit({ kind: "key", provider, item })}
                      onDelete={() => onDelete({ kind: "key", provider, item })}
                    />
                  </div>
                );
              })}
            </TabsContent>
          </AnimatedHeight>
        </Tabs>
      </SettingsGroup>
    </div>
  );
}
