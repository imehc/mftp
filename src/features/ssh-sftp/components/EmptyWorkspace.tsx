import { Trans, useLingui } from "@lingui/react/macro";
import {
  Folder,
  KeyRound,
  PanelLeft,
  Plus,
  Server,
  Terminal as TerminalIcon,
  TerminalSquare,
} from "lucide-react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { HairlineList, StateView, SurfacePanel } from "~/components/workbench";
import { formatHostTarget } from "~/features/ssh-sftp/components/hosts/use-host-actions";
import { isMacosPlatform, isMobilePlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useHostsStore } from "~/store/hosts";
import type { Host, Session } from "~/types";

const QUICK_LAUNCH_LIMIT = 6;

/**
 * SSH / SFTP 无打开会话时的空工作区：
 * 无主机时引导创建，有主机时提供紧凑快速连接启动台，支持一键进入终端或文件管理。
 */
export default function EmptyWorkspace({
  showOpenHostsAction,
  onHosts,
  onConnect,
  onCreateHost,
  onOpenKeys,
}: {
  showOpenHostsAction: boolean;
  onHosts: () => void;
  onConnect: (host: Host, view?: Session["view"]) => void;
  onCreateHost: () => void;
  onOpenKeys: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const hosts = useHostsStore((s) => s.hosts);
  const loading = useHostsStore((s) => s.loading);
  const macos = isMacosPlatform();

  if (loading && hosts.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <StateView kind="loading" title={<Trans>加载中…</Trans>} />
      </div>
    );
  }

  if (hosts.length === 0) {
    return (
      <div
        data-material-paint-region=""
        className="flex h-full items-center justify-center p-6"
      >
        <StateView
          kind="empty"
          icon={<TerminalSquare className="size-4" />}
          title={
            <Trans comment="SSH/SFTP 工具在无主机时的空状态标题">
              暂无主机
            </Trans>
          }
          description={
            <Trans>添加第一台 SSH 主机，即可打开终端、管理文件与监控系统</Trans>
          }
          action={
            <>
              <Button variant="soft" size="sm" onClick={onCreateHost}>
                <Plus data-icon="inline-start" />
                <Trans>新建主机</Trans>
              </Button>
              <Button variant="ghost" size="sm" onClick={onOpenKeys}>
                <KeyRound data-icon="inline-start" />
                <Trans>密钥管理</Trans>
              </Button>
            </>
          }
        />
      </div>
    );
  }

  const quickHosts = hosts.slice(0, QUICK_LAUNCH_LIMIT);
  const shortcut = macos ? "⌘K" : "Ctrl K";

  return (
    <div
      data-material-paint-region=""
      className="app-scroll-safe-end flex h-full overflow-y-auto overscroll-contain p-4 md:p-6"
    >
      <div className="m-auto flex w-full max-w-lg flex-col gap-4">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span className="bg-muted text-muted-foreground flex size-9 items-center justify-center rounded-lg">
            <TerminalSquare className="size-4" />
          </span>
          <h2 className="text-sm font-medium">
            <Trans comment="SSH/SFTP 工具在无打开会话时的空状态标题">
              暂无连接
            </Trans>
          </h2>
          <p className="app-description">
            {showOpenHostsAction ? (
              <Trans>选择下方主机直连，或打开完整主机列表</Trans>
            ) : (
              <Trans>在左侧或下方选择主机，一键进入终端或文件管理</Trans>
            )}
          </p>
        </div>

        <SurfacePanel
          variant="inset"
          action={
            showOpenHostsAction ? (
              <Button variant="ghost" size="xs" onClick={onHosts}>
                {desktop ? <PanelLeft data-icon="inline-start" /> : null}
                <Trans>全部主机</Trans>
              </Button>
            ) : null
          }
        >
          <HairlineList>
            {quickHosts.map((host) => (
              <div
                key={host.id}
                className="group/quick flex items-center gap-2.5 py-2 first:pt-0.5 last:pb-0.5"
              >
                <button
                  type="button"
                  onClick={() => onConnect(host, "terminal")}
                  className="hover:text-primary flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left transition-colors outline-none"
                >
                  <span className="bg-muted/70 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md">
                    <Server aria-hidden className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">
                      {host.label}
                    </span>
                    <span className="text-muted-foreground block truncate font-mono text-[11px]">
                      {formatHostTarget(host)}
                    </span>
                  </span>
                </button>
                <ActionGroup
                  material={desktop}
                  size="sm"
                  className="gap-1"
                  aria-label={t`快速连接`}
                >
                  {desktop ? (
                    <ActionGroupItem
                      variant="ghost"
                      size="xs"
                      onClick={() => onConnect(host, "terminal")}
                      aria-label={t`打开终端`}
                    >
                      <TerminalIcon data-icon="inline-start" aria-hidden />
                      <Trans>终端</Trans>
                    </ActionGroupItem>
                  ) : null}
                  <ActionGroupItem
                    variant="ghost"
                    size={desktop ? "xs" : "icon-xs"}
                    onClick={() => onConnect(host, "sftp")}
                    aria-label={t`打开文件`}
                    title={desktop ? undefined : t`打开文件`}
                  >
                    <Folder
                      data-icon={desktop ? "inline-start" : undefined}
                      aria-hidden
                    />
                    {desktop ? <Trans>文件</Trans> : null}
                  </ActionGroupItem>
                </ActionGroup>
              </div>
            ))}
          </HairlineList>
        </SurfacePanel>

        {!isMobilePlatform() ? (
          <p className="text-muted-foreground/75 hidden text-center text-[11px] md:block">
            <Trans>
              按{" "}
              <kbd className="border-border bg-muted/60 rounded border px-1 py-0.5 font-mono text-[10.5px]">
                {shortcut}
              </kbd>{" "}
              可在任意页面直连已保存主机
            </Trans>
          </p>
        ) : null}
      </div>
    </div>
  );
}
