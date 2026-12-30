import { Trans, useLingui } from "@lingui/react/macro";
import {
  ArrowDownUp,
  ArrowLeft,
  BookMarked,
  Copy,
  HardDrive,
  Languages,
  LoaderCircle,
  MonitorSmartphone,
  RefreshCw,
  TerminalSquare,
  Trash2,
} from "lucide-react";
import { useRef } from "react";

import AppLogo from "~/components/AppLogo";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
import AgentCacheSetting from "~/features/agent-sessions/AgentCacheSetting";
import { BackLink } from "~/features/navigation/BackLink";
import { usePoetrySyncProgress } from "~/features/poetry/sync-progress";
import SettingsControl from "~/features/settings/SettingsControl";
import {
  SettingsGroup,
  SettingsInfoRow,
} from "~/features/settings/SettingsEntry";
import SettingsScrollArea from "~/features/settings/SettingsScrollArea";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { isDesktopPlatform } from "~/lib/platform";
import { useSessionsStore } from "~/store/sessions";
import { useTransfersStore } from "~/store/transfers";

import DataManagementDialogs from "./DataManagementDialogs";
import { EnvironmentField } from "./EnvironmentField";
import { useAbout } from "./use-about";

/**
 * 关于与存储内容面板：
 * 与前 6 项设置页保持完全一致的 max-w-2xl + SettingsGroup 单列节奏，
 * 存储明细直接平铺展示与清理（不再藏进二级弹窗），运行状态采用统一 SettingsInfoRow。
 */
export default function AboutPanel({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const clearTriggerRef = useRef<HTMLButtonElement | null>(null);
  const c = useAbout();
  const sessions = useSessionsStore((s) => s.sessions);
  const transfers = useTransfersStore((s) => s.transfers);
  const sync = usePoetrySyncProgress();
  const activeSessions = sessions.filter(
    (s) => s.status === "connecting" || s.status === "connected",
  ).length;
  const activeTransfers = transfers.filter(
    (s) => s.status === "running",
  ).length;
  const scannedFiles = c.usageProgress?.scannedFiles ?? 0;
  const usageStageLabel = c.usageStageLabel;

  const actions = (
    <ActionGroup aria-label={t`关于与存储操作`} className="gap-1">
      <ActionGroupItem
        size="icon-sm"
        aria-label={t`复制环境信息`}
        title={t`复制环境信息`}
        disabled={!c.environment}
        onClick={() => void c.copyEnvironmentInfo()}
      >
        <Copy />
      </ActionGroupItem>
      <ActionGroupItem
        size="icon-sm"
        aria-label={t`刷新状态`}
        title={t`刷新状态`}
        disabled={c.loading || c.busy}
        onClick={() => void c.reload()}
      >
        <RefreshCw
          className={c.loading ? "motion-safe:animate-spin" : undefined}
        />
      </ActionGroupItem>
    </ActionGroup>
  );

  return (
    <>
      {!embedded ? (
        <ToolPageHeader
          showHome={false}
          title={<Trans>关于</Trans>}
          leading={
            <Button variant="ghost" size="icon-sm" asChild>
              <BackLink to="/settings" aria-label={t`返回设置`}>
                <ArrowLeft />
              </BackLink>
            </Button>
          }
          trailing={actions}
        />
      ) : null}

      <SettingsScrollArea bottomInset="scroll">
        <div
          data-settings-about=""
          className="mx-auto flex w-full max-w-2xl flex-col gap-5"
        >
          {/* 应用信息头 */}
          <div className="flex shrink-0 items-center justify-between gap-3 py-1">
            <div className="flex items-center gap-3">
              <AppLogo decorative className="size-10 rounded-xl" />
              <div>
                <h2 className="text-base font-semibold">MFTP</h2>
                <p className="app-description">
                  <Trans>本地文件与数据工具</Trans>
                </p>
              </div>
            </div>
            {embedded ? actions : null}
          </div>

          {c.error || c.versionError ? (
            <InlineErrorBanner
              action={
                <Button
                  variant="outline"
                  size="xs"
                  disabled={c.loading || c.busy}
                  onClick={() => void c.reload()}
                >
                  <Trans>重试</Trans>
                </Button>
              }
            >
              {describeError(c.error ?? c.versionError, t)}
            </InlineErrorBanner>
          ) : null}

          <SettingsGroup title={<Trans>环境信息</Trans>}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 px-3.5 py-3.5 sm:grid-cols-3">
              {c.environmentFields.map((field) => (
                <EnvironmentField
                  key={field.label}
                  label={field.label}
                  value={field.value}
                />
              ))}
            </dl>
          </SettingsGroup>

          <SettingsGroup title={<Trans>运行状态</Trans>}>
            <SettingsInfoRow
              icon={TerminalSquare}
              title="SSH / SFTP"
              value={activeSessions ? String(activeSessions) : t`空闲`}
            />
            <SettingsInfoRow
              icon={ArrowDownUp}
              title={t`文件传输`}
              value={activeTransfers ? String(activeTransfers) : t`空闲`}
            />
            <SettingsInfoRow
              icon={Languages}
              title={t`翻译引擎`}
              value={c.translationStatus ?? "—"}
            />
            {isDesktopPlatform() ? (
              <SettingsInfoRow
                icon={MonitorSmartphone}
                title={t`局域网服务`}
                value={
                  c.lanError
                    ? t`状态读取失败`
                    : c.lan
                      ? c.lan.running
                        ? t`运行中`
                        : t`未启动`
                      : "—"
                }
              />
            ) : null}
            <SettingsInfoRow
              icon={BookMarked}
              title={t`诗词同步`}
              value={
                sync.stale ? t`等待确认` : sync.active ? t`运行中` : t`空闲`
              }
            />
            {c.lanError ? (
              <div className="p-3">
                <InlineErrorBanner>
                  {describeError(c.lanError, t)}
                </InlineErrorBanner>
              </div>
            ) : null}
          </SettingsGroup>

          <SettingsGroup
            title={<Trans>本地存储</Trans>}
            description={t`主数据库和密钥文件包含正在使用的记录，请在对应模块内清理。`}
            action={
              <span
                data-about-storage-summary=""
                className="text-muted-foreground flex items-center gap-2 text-xs font-medium tabular-nums"
              >
                {c.usage && c.usageFetching && c.usageProgress ? (
                  <span role="status" className="font-normal">
                    {scannedFiles > 0 ? (
                      <Trans comment="准备传输或统计存储时已扫描的文件数量">
                        已扫描 {scannedFiles} 个文件
                      </Trans>
                    ) : (
                      <Trans>正在统计{usageStageLabel}…</Trans>
                    )}
                  </span>
                ) : null}
                <span>{c.usage ? formatBytes(c.usage.totalBytes) : "—"}</span>
              </span>
            }
          >
            {!c.usage && c.usageLoading ? (
              <div
                data-settings-row=""
                role="status"
                className="text-muted-foreground flex min-h-12 items-center gap-3 px-3.5 py-2.5 text-xs"
              >
                <LoaderCircle
                  aria-hidden
                  className="size-4 shrink-0 motion-safe:animate-spin"
                />
                <span className="tabular-nums">
                  {c.usageProgress && usageStageLabel ? (
                    scannedFiles > 0 ? (
                      <Trans>
                        正在统计{usageStageLabel} · 已扫描 {scannedFiles} 个文件
                      </Trans>
                    ) : (
                      <Trans>正在统计{usageStageLabel}…</Trans>
                    )
                  ) : (
                    <Trans>正在统计本地存储…</Trans>
                  )}
                </span>
              </div>
            ) : null}
            {c.storageRows.map(({ key, label, bytes, module }) => (
              <div
                key={key}
                data-settings-row=""
                className="flex min-h-14 items-center justify-between gap-3 px-3.5 py-2.5 md:min-h-12"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <HardDrive
                    aria-hidden
                    className="text-muted-foreground size-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{label}</div>
                    <div className="app-description tabular-nums">
                      {bytes === null ? "—" : formatBytes(bytes)}
                    </div>
                  </div>
                </div>
                {module ? (
                  <Button
                    variant={liquid ? "outline" : "ghost"}
                    size="xs"
                    disabled={c.busy || c.loading || !!c.error || !bytes}
                    onClick={(event) => {
                      clearTriggerRef.current = event.currentTarget;
                      c.selectTarget(module);
                    }}
                    aria-label={t({
                      message: `清理${label}`,
                      comment: "存储明细行的清理按钮，label 是分类名",
                    })}
                  >
                    <Trans>清理</Trans>
                  </Button>
                ) : null}
              </div>
            ))}
            {c.usage ? (
              <AgentCacheSetting
                bytes={c.usage.agentSessionCacheBytes}
                disabled={c.busy || c.loading || !!c.error}
                onCleared={() => void c.reload()}
              />
            ) : null}
          </SettingsGroup>

          <SettingsGroup title={<Trans>重置</Trans>}>
            <SettingsControl
              id="about-reset-all"
              icon={Trash2}
              title={<Trans>清空所有数据</Trans>}
              description={
                isDesktopPlatform()
                  ? t`恢复首次打开状态，下载目录与共享目录中的文件会保留。`
                  : t`恢复首次打开状态，下载目录中的文件会保留。`
              }
              compact
            >
              <Button
                id="about-reset-all"
                variant="destructive"
                size="sm"
                disabled={c.busy}
                onClick={(event) => {
                  clearTriggerRef.current = event.currentTarget;
                  c.selectTarget("all");
                }}
              >
                <Trans>清空</Trans>
              </Button>
            </SettingsControl>
          </SettingsGroup>
        </div>
      </SettingsScrollArea>

      <DataManagementDialogs controller={c} returnFocusRef={clearTriggerRef} />
    </>
  );
}
