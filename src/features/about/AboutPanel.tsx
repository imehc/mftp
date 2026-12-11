import { Trans, useLingui } from "@lingui/react/macro";
import {
  ArrowDownUp,
  ArrowLeft,
  BookMarked,
  Copy,
  HardDrive,
  Languages,
  RefreshCw,
  TerminalSquare,
  Trash2,
  Wifi,
} from "lucide-react";

import AppLogo from "~/components/AppLogo";
import AppPageContent from "~/components/AppPageContent";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { BackLink } from "~/features/navigation/BackLink";
import { usePoetrySyncProgress } from "~/features/poetry/sync-progress";
import SettingsControl from "~/features/settings/SettingsControl";
import {
  SettingsGroup,
  SettingsInfoRow,
} from "~/features/settings/SettingsEntry";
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

  const actions = (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t`复制环境信息`}
        title={t`复制环境信息`}
        disabled={!c.environment}
        onClick={() => void c.copyEnvironmentInfo()}
      >
        <Copy />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t`刷新状态`}
        title={t`刷新状态`}
        disabled={c.loading || c.busy}
        onClick={() => void c.reload()}
      >
        <RefreshCw
          className={c.loading ? "motion-safe:animate-spin" : undefined}
        />
      </Button>
    </div>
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

      <AppPageContent bottomInset="scroll">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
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
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{describeError(c.error ?? c.versionError, t)}</span>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={c.loading || c.busy}
                  onClick={() => void c.reload()}
                >
                  <Trans>重试</Trans>
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          <SettingsGroup title={<Trans>环境信息</Trans>}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 px-4 py-3.5 sm:grid-cols-3">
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
                icon={Wifi}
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
              <div
                role="alert"
                className="text-destructive px-3.5 py-2.5 text-xs wrap-break-word"
              >
                {describeError(c.lanError, t)}
              </div>
            ) : null}
          </SettingsGroup>

          <SettingsGroup
            title={<Trans>本地存储</Trans>}
            description={t`主数据库和密钥文件包含正在使用的记录，请在对应模块内清理。`}
            action={
              <span className="text-muted-foreground text-xs font-medium tabular-nums">
                {c.usage ? formatBytes(c.usage.totalBytes) : "—"}
              </span>
            }
          >
            {c.storageRows.map(({ key, label, bytes, module }) => (
              <div
                key={key}
                className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5"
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
                    variant="ghost"
                    size="xs"
                    disabled={c.busy || c.loading || !!c.error || !bytes}
                    onClick={() => c.selectTarget(module)}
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
          </SettingsGroup>

          <SettingsGroup title={<Trans>重置</Trans>}>
            <SettingsControl
              id="about-reset-all"
              icon={Trash2}
              title={<Trans>清空所有数据</Trans>}
              description={t`恢复首次打开状态，下载目录与共享目录中的文件会保留。`}
              compact
            >
              <Button
                id="about-reset-all"
                variant="destructive"
                size="sm"
                disabled={c.busy}
                onClick={() => c.selectTarget("all")}
              >
                <Trans>清空</Trans>
              </Button>
            </SettingsControl>
          </SettingsGroup>
        </div>
      </AppPageContent>

      <DataManagementDialogs controller={c} />
    </>
  );
}
