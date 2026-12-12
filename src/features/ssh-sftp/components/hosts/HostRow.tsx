import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Copy,
  Ellipsis,
  Folder,
  KeyRound,
  LoaderCircle,
  Pencil,
  Server,
  Terminal,
  Trash2,
  Unplug,
} from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "~/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { formatHostTarget } from "~/features/ssh-sftp/components/hosts/use-host-actions";
import type { Host, Session } from "~/types";

/** 主机列表行：与全站主从侧栏保持同一紧凑高亮、状态点与右键/悬停菜单语言。 */
export default function HostRow({
  host,
  active,
  session,
  busy,
  onConnect,
  onOpenSftp,
  onDisconnect,
  onCopyAddress,
  onEdit,
  onDelete,
}: {
  host: Host;
  active: boolean;
  session?: Session;
  busy: boolean;
  onConnect: () => void;
  onOpenSftp: () => void;
  onDisconnect: () => void;
  onCopyAddress: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useLingui();
  const status = session?.status;
  const connected = status === "connected";
  const hasError = status === "error";
  const isClosed = status === "closed";
  const target = formatHostTarget(host);

  const viewLabel =
    connected && session
      ? session.view === "sftp"
        ? t`文件`
        : session.view === "monitor"
          ? t`监控`
          : t`终端`
      : null;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group/host relative flex items-center gap-1.5 rounded-lg px-2.5 py-2 transition-colors",
            active
              ? "bg-accent text-foreground"
              : "text-foreground/90 hover:bg-accent/60",
          )}
        >
          {active ? (
            <span
              aria-hidden
              className="bg-primary absolute top-2 bottom-2 left-0 w-0.5 rounded-r-full"
            />
          ) : null}

          <button
            type="button"
            className="focus-visible:ring-ring flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2"
            onClick={onConnect}
            disabled={busy}
            title={connected ? t`切换到连接` : t`连接`}
          >
            <span
              className={cn(
                "relative flex size-7 shrink-0 items-center justify-center rounded-md transition-colors",
                connected
                  ? "bg-success/12 text-success"
                  : hasError
                    ? "bg-destructive/10 text-destructive"
                    : active
                      ? "bg-primary/12 text-primary"
                      : "bg-muted/70 text-muted-foreground",
              )}
            >
              {busy ? (
                <LoaderCircle className="size-3.5 motion-safe:animate-spin" />
              ) : (
                <Server aria-hidden className="size-3.5" />
              )}
              {connected && !busy ? (
                <span
                  aria-label={t`已连接`}
                  className="bg-success ring-background absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2"
                />
              ) : hasError ? (
                <span
                  aria-label={t`失败`}
                  className="bg-destructive ring-background absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2"
                />
              ) : null}
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="min-w-0 truncate text-[13px] font-medium">
                  {host.label}
                </span>
                {host.authType === "key" ? (
                  <KeyRound
                    aria-hidden
                    className="text-muted-foreground/75 size-3 shrink-0"
                  />
                ) : null}
                {viewLabel ? (
                  <span className="bg-muted text-muted-foreground shrink-0 rounded px-1 py-0.25 text-[10px] leading-tight font-medium">
                    {viewLabel}
                  </span>
                ) : isClosed ? (
                  <span className="text-muted-foreground/80 shrink-0 text-[10px]">
                    <Trans>已断开</Trans>
                  </span>
                ) : null}
              </span>
              <span className="text-muted-foreground mt-0.5 block truncate font-mono text-[11px]">
                {target}
              </span>
            </span>
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t`主机操作`}
                className="bg-background/95 ring-border/70 shrink-0 transition-opacity motion-reduce:transition-none md:pointer-events-none md:absolute md:top-1/2 md:right-2 md:z-10 md:-translate-y-1/2 md:opacity-0 md:shadow-xs md:ring-1 md:backdrop-blur-xs md:group-focus-within/host:pointer-events-auto md:group-focus-within/host:opacity-100 md:group-hover/host:pointer-events-auto md:group-hover/host:opacity-100 md:group-has-data-[state=open]/host:pointer-events-auto md:group-has-data-[state=open]/host:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none pointer-coarse:ring-0"
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="ui-density-adaptive min-w-36"
            >
              <DropdownMenuItem disabled={busy} onSelect={onConnect}>
                <Terminal />
                {connected ? t`打开终端` : t`连接终端`}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={busy} onSelect={onOpenSftp}>
                <Folder />
                <Trans>打开文件</Trans>
              </DropdownMenuItem>
              {connected ? (
                <DropdownMenuItem disabled={busy} onSelect={onDisconnect}>
                  <Unplug />
                  <Trans>断开连接</Trans>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onCopyAddress}>
                <Copy />
                <Trans>复制地址</Trans>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil />
                <Trans>编辑</Trans>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 />
                <Trans>删除</Trans>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent className="ui-density-adaptive min-w-36">
        <ContextMenuItem disabled={busy} onSelect={onConnect}>
          <Terminal />
          {connected ? t`打开终端` : t`连接终端`}
        </ContextMenuItem>
        <ContextMenuItem disabled={busy} onSelect={onOpenSftp}>
          <Folder />
          <Trans>打开文件</Trans>
        </ContextMenuItem>
        {connected ? (
          <ContextMenuItem disabled={busy} onSelect={onDisconnect}>
            <Unplug />
            <Trans>断开连接</Trans>
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={onCopyAddress}>
          <Copy />
          <Trans>复制地址</Trans>
        </ContextMenuItem>
        <ContextMenuItem onSelect={onEdit}>
          <Pencil />
          <Trans>编辑</Trans>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 />
          <Trans>删除</Trans>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
