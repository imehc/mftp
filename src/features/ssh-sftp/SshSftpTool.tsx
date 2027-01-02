import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  KeyRound,
  LoaderCircle,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Group,
  Panel,
  type PanelImperativeHandle,
  Separator,
} from "react-resizable-panels";
import { toast } from "sonner";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "~/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  useLiquidPageActive,
  withLiquidPage,
} from "~/components/workbench/LiquidPageScope";
import { SidebarDividerRail } from "~/components/workbench/SidebarDivider";
import EmptyWorkspace from "~/features/ssh-sftp/components/EmptyWorkspace";
import HostForm from "~/features/ssh-sftp/components/hosts/HostForm";
import HostKeyPrompt, {
  type HostKeyChallenge,
  parseHostKeyChallenge,
} from "~/features/ssh-sftp/components/hosts/HostKeyPrompt";
import PassphrasePrompt from "~/features/ssh-sftp/components/hosts/PassphrasePrompt";
import { useHostActions } from "~/features/ssh-sftp/components/hosts/use-host-actions";
import KeyManager from "~/features/ssh-sftp/components/keys/KeyManager";
import SftpPanel from "~/features/ssh-sftp/components/sftp/SftpPanel";
import Sidebar from "~/features/ssh-sftp/components/Sidebar";
import TabBar from "~/features/ssh-sftp/components/terminal/TabBar";
import Terminal from "~/features/ssh-sftp/components/terminal/Terminal";
import { retryTerminalSession } from "~/features/ssh-sftp/runtime/terminalRuntime";
import { SshSftpMaterial } from "~/features/ssh-sftp/SshSftpMaterial";
import { describeError } from "~/lib/errors";
import * as ipc from "~/lib/ipc";
import { invalidateData } from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useHostsStore } from "~/store/hosts";
import { useSessionsStore } from "~/store/sessions";
import { useSettingsStore } from "~/store/settings";
import type { Host, Session } from "~/types";

// 懒加载：监控面板会引入图表库，而应用的其它部分并不需要它；
// 仅在真正打开监控视图时才付出这个代价。
const SystemMonitorPanel = lazy(
  () => import("~/features/ssh-sftp/components/monitor/SystemMonitorPanel"),
);

function Workspace({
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
  const sessions = useSessionsStore((s) => s.sessions);
  const activeId = useSessionsStore((s) => s.activeId);
  const [fileSessions, setFileSessions] = useState<string[]>([]);
  const nextFileSessions = sessions
    .filter(
      (session) =>
        !session.id.startsWith("tab-") &&
        (session.view === "sftp" || fileSessions.includes(session.id)),
    )
    .map((session) => session.id);
  if (nextFileSessions.join() !== fileSessions.join())
    setFileSessions(nextFileSessions);

  return (
    <main
      data-ssh-workspace=""
      className="bg-background flex h-full min-w-0 flex-1 flex-col overflow-hidden"
    >
      <TabBar onHosts={onHosts} showOpenHostsAction={showOpenHostsAction} />
      <div
        data-ssh-workspace-content=""
        className="relative flex-1 overflow-hidden"
      >
        {sessions.length === 0 ? (
          <EmptyWorkspace
            showOpenHostsAction={showOpenHostsAction}
            onHosts={onHosts}
            onConnect={onConnect}
            onCreateHost={onCreateHost}
            onOpenKeys={onOpenKeys}
          />
        ) : null}
        {/* 保持每个会话都挂载，以便终端保留自身状态。 */}
        {sessions.map((session) => (
          <div
            key={session.id}
            className="absolute inset-0"
            style={{
              display: session.id === activeId ? "block" : "none",
            }}
          >
            {/* 终端保持挂载，使 shell 在视图切换间保持存活。 */}
            <div
              className="h-full"
              style={{
                display: session.view === "terminal" ? "block" : "none",
              }}
            >
              <Terminal session={session} />
            </div>
            {/* 文件视图首次打开后保留目录与滚动，关闭会话才卸载。 */}
            {fileSessions.includes(session.id) && (
              <div
                className="h-full"
                style={{ display: session.view === "sftp" ? "block" : "none" }}
              >
                <SftpPanel
                  session={session}
                  visible={session.id === activeId && session.view === "sftp"}
                />
              </div>
            )}
            {session.view === "monitor" && !session.id.startsWith("tab-") && (
              <Suspense
                fallback={
                  <div
                    role="status"
                    className="text-muted-foreground flex h-full items-center justify-center gap-2 text-xs"
                  >
                    <LoaderCircle className="size-4 motion-safe:animate-spin" />
                    <Trans>加载中…</Trans>
                  </div>
                }
              >
                <SystemMonitorPanel session={session} />
              </Suspense>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}

function SshSftpTool() {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const ensureHosts = useHostsStore((s) => s.ensureLoaded);
  useEffect(() => {
    void ensureHosts().catch(() => undefined);
  }, [ensureHosts]);

  const compact = !useDesktopLayout();
  const singleRowHosts = useLiquidPageActive() && !compact;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  const [drawerBreakpoint, setDrawerBreakpoint] = useState(compact);
  if (drawerBreakpoint !== compact) {
    setDrawerBreakpoint(compact);
    setDrawerOpen(false);
  }

  const sidebarPanelRef = useRef<PanelImperativeHandle | null>(null);
  const sidebarSize = useSettingsStore((s) => s.sidebarSize);
  const sidebarCollapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const setSidebarSize = useSettingsStore((s) => s.setSidebarSize);
  const setSidebarCollapsed = useSettingsStore((s) => s.setSidebarCollapsed);

  const [formOpen, setFormOpen] = useState(false);
  const [editingHost, setEditingHost] = useState<Host | null>(null);
  const [keysOpen, setKeysOpen] = useState(false);
  const [trustingHostKey, setTrustingHostKey] = useState(false);
  const [dismissedError, setDismissedError] = useState<unknown>(null);

  const {
    activeId,
    sessionByHost,
    pendingHost,
    setPendingHost,
    deleteTarget,
    setDeleteTarget,
    disconnecting,
    connect,
    disconnect,
    confirmDelete,
    reorder,
    submitPassphrase,
    copyAddress,
  } = useHostActions(compact);

  // 从抽屉里连接 / 切换会话后自动收起抽屉。
  const sessions = useSessionsStore((s) => s.sessions);
  const activeSession = sessions.find((s) => s.id === activeId) ?? null;
  const activeHostKeyChallenge =
    activeSession?.status === "error" &&
    activeSession.error &&
    activeSession.error !== dismissedError
      ? parseHostKeyChallenge(activeSession.error)
      : null;

  async function handleTrustSessionHostKey(challenge: HostKeyChallenge) {
    if (!activeSession || trustingHostKey) return;
    setTrustingHostKey(true);
    try {
      await ipc.sshKnownHostTrust({
        host: challenge.host,
        port: challenge.port,
        keyType: challenge.keyType,
        fingerprint: challenge.fingerprint,
        publicKey: challenge.publicKey,
      });
      void invalidateData(["ssh-known-hosts"]);
      retryTerminalSession(activeSession.id);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setTrustingHostKey(false);
    }
  }

  const sessionCount = sessions.length;
  const previousRef = useRef({
    sessionCount,
    activeId,
  });
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = {
      sessionCount,
      activeId,
    };
    if (
      sessionCount > previous.sessionCount ||
      activeId !== previous.activeId
    ) {
      setDrawerOpen(false);
    }
  }, [sessionCount, activeId]);

  useEffect(() => {
    if (compact) return;
    if (sidebarCollapsed) sidebarPanelRef.current?.collapse();
  }, [sidebarCollapsed, compact]);

  // 断点切换只改变侧栏呈现方式：会话所在的 Workspace 始终挂在同一位置。
  const wasCompactRef = useRef(compact);
  useEffect(() => {
    if (wasCompactRef.current === compact) return;
    wasCompactRef.current = compact;
    if (compact) {
      sidebarPanelRef.current?.collapse();
    } else if (!useSettingsStore.getState().sidebarCollapsed) {
      sidebarPanelRef.current?.expand();
    }
  }, [compact]);

  function toggleDesktopSidebar() {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
      sidebarPanelRef.current?.expand();
    } else {
      setSidebarCollapsed(true);
      sidebarPanelRef.current?.collapse();
    }
  }

  function openCreateHost() {
    setEditingHost(null);
    setFormOpen(true);
  }

  function openEditHost(host: Host) {
    setEditingHost(host);
    setFormOpen(true);
  }

  const defaultLayout = {
    sidebar: compact || sidebarCollapsed ? 0 : sidebarSize,
    workspace: Math.max(
      0,
      100 - (compact || sidebarCollapsed ? 0 : sidebarSize),
    ),
  };

  const value = deleteTarget?.label;

  return (
    <SshSftpMaterial compact={compact}>
      <div
        data-ssh-page=""
        className="workbench-pane ui-density-adaptive bg-background text-foreground flex h-full w-full flex-col overflow-hidden"
      >
        {liquid ? (
          <h1 className="sr-only">{t`SSH / SFTP`}</h1>
        ) : (
          <ToolPageHeader
            title={t`SSH / SFTP`}
            leading={
              compact ? (
                <Button
                  data-material-paint-region=""
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setDrawerOpen(true)}
                  aria-label={t`打开主机列表`}
                >
                  <PanelLeft />
                </Button>
              ) : (
                <Tooltip liquidMode="essential">
                  <TooltipTrigger asChild>
                    <Button
                      data-material-paint-region=""
                      variant="ghost"
                      size="icon-sm"
                      onClick={toggleDesktopSidebar}
                      aria-label={
                        sidebarCollapsed ? t`展开主机列表` : t`收起主机列表`
                      }
                    >
                      {sidebarCollapsed ? (
                        <PanelLeftOpen />
                      ) : (
                        <PanelLeftClose />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    {sidebarCollapsed ? t`展开主机列表` : t`收起主机列表`}
                  </TooltipContent>
                </Tooltip>
              )
            }
            trailing={
              <div
                data-material-paint-region=""
                className="flex items-center gap-1"
              >
                <Button
                  data-material-paint-region=""
                  variant="ghost"
                  size={compact ? "icon-sm" : "sm"}
                  onClick={() => setKeysOpen(true)}
                  aria-label={t`密钥管理`}
                  title={t`密钥管理`}
                >
                  <KeyRound data-icon={compact ? undefined : "inline-start"} />
                  {!compact ? <Trans>密钥</Trans> : null}
                </Button>
                <Button
                  data-material-paint-region=""
                  variant="soft"
                  size={compact ? "icon-sm" : "sm"}
                  onClick={openCreateHost}
                  aria-label={t`新建主机`}
                  title={t`新建主机`}
                >
                  <Plus data-icon={compact ? undefined : "inline-start"} />
                  {!compact ? <Trans>新建主机</Trans> : null}
                </Button>
              </div>
            }
          />
        )}

        <Group
          orientation="horizontal"
          disabled={liquid}
          defaultLayout={defaultLayout}
          onLayoutChanged={(layout) => {
            if (compact) return;
            const sidebar = layout.sidebar;
            if (typeof sidebar !== "number") return;
            const collapsed =
              sidebarPanelRef.current?.isCollapsed() ?? sidebar <= 1;
            if (!collapsed && Math.abs(sidebar - sidebarSize) > 0.1) {
              setSidebarSize(sidebar);
            }
          }}
          className="panel-group min-h-0 flex-1 overflow-hidden"
        >
          <Panel
            panelRef={sidebarPanelRef}
            id="sidebar"
            className="sidebar-panel h-full overflow-hidden"
            onResize={(size, _id, previousSize) => {
              if (compact || !previousSize) return;
              const collapsed =
                sidebarPanelRef.current?.isCollapsed() ?? size.inPixels <= 1;
              if (collapsed !== sidebarCollapsed) {
                setSidebarCollapsed(collapsed);
              }
            }}
            minSize={singleRowHosts ? "16rem" : "15rem"}
            maxSize="26rem"
            collapsedSize="0px"
            collapsible
          >
            {compact ? null : (
              <div
                inert={sidebarCollapsed || undefined}
                aria-hidden={sidebarCollapsed || undefined}
                className={cn(
                  "h-full transition-opacity duration-200 motion-reduce:transition-none",
                  !liquid && "min-w-60",
                )}
                style={{ opacity: sidebarCollapsed ? 0 : 1 }}
              >
                <Sidebar
                  activeId={activeId}
                  sessionByHost={sessionByHost}
                  disconnecting={disconnecting}
                  onConnect={(host, view) => void connect(host, view)}
                  onDisconnect={(host) => void disconnect(host)}
                  onCopyAddress={(host) => void copyAddress(host)}
                  onCreateHost={openCreateHost}
                  onEditHost={openEditHost}
                  onDeleteHost={setDeleteTarget}
                  onOpenKeys={() => setKeysOpen(true)}
                  onReorder={reorder}
                />
              </div>
            )}
          </Panel>
          {liquid && !compact ? (
            <SidebarDividerRail
              collapsed={sidebarCollapsed}
              onToggle={toggleDesktopSidebar}
              label={sidebarCollapsed ? t`展开主机列表` : t`收起主机列表`}
            />
          ) : (
            <Separator
              className={
                compact
                  ? "hidden"
                  : sidebarCollapsed
                    ? "pointer-events-none w-0 shrink-0 opacity-0 transition-opacity duration-200"
                    : "bg-border hover:bg-primary/40 data-[separator=active]:bg-primary/60 relative w-px shrink-0 transition-[background-color,opacity] duration-200 after:absolute after:inset-y-0 after:-left-1 after:w-2.5 after:content-['']"
              }
              aria-label={t`调整左侧面板宽度`}
            />
          )}
          <Panel
            id="workspace"
            minSize={compact ? undefined : "18rem"}
            className="h-full overflow-hidden"
          >
            <Workspace
              showOpenHostsAction={compact || (!liquid && sidebarCollapsed)}
              onHosts={() => {
                if (compact) {
                  setDrawerOpen(true);
                } else {
                  setSidebarCollapsed(false);
                  sidebarPanelRef.current?.expand();
                }
              }}
              onConnect={(host, view) => void connect(host, view)}
              onCreateHost={openCreateHost}
              onOpenKeys={() => setKeysOpen(true)}
            />
          </Panel>
        </Group>

        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent
            materialVariant="panel"
            data-ssh-panel=""
            ref={drawerRef}
            tabIndex={-1}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              drawerOpenerRef.current = document.activeElement as HTMLElement;
              drawerRef.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              if (drawerOpenerRef.current?.isConnected) {
                event.preventDefault();
                drawerOpenerRef.current.focus();
              }
            }}
            side="left"
            showCloseButton={false}
            className="w-full max-w-full gap-0 md:max-w-md"
          >
            <SheetTitle className="sr-only">
              <Trans>主机列表</Trans>
            </SheetTitle>
            <div className="min-h-0 flex-1 overflow-hidden">
              <Sidebar
                overlay
                activeId={activeId}
                sessionByHost={sessionByHost}
                disconnecting={disconnecting}
                onCloseOverlay={() => setDrawerOpen(false)}
                onConnect={(host, view) => void connect(host, view)}
                onDisconnect={(host) => void disconnect(host)}
                onCopyAddress={(host) => void copyAddress(host)}
                onCreateHost={() => {
                  setDrawerOpen(false);
                  openCreateHost();
                }}
                onEditHost={(host) => {
                  setDrawerOpen(false);
                  openEditHost(host);
                }}
                onDeleteHost={setDeleteTarget}
                onOpenKeys={() => {
                  setDrawerOpen(false);
                  setKeysOpen(true);
                }}
                onReorder={reorder}
              />
            </div>
          </SheetContent>
        </Sheet>

        <HostForm
          open={formOpen}
          onOpenChange={setFormOpen}
          host={editingHost}
        />
        <KeyManager open={keysOpen} onOpenChange={setKeysOpen} />
        <PassphrasePrompt
          host={pendingHost}
          onClose={() => setPendingHost(null)}
          onSubmit={submitPassphrase}
        />
        <HostKeyPrompt
          challenge={activeHostKeyChallenge}
          busy={trustingHostKey}
          onCancel={() => {
            if (activeSession?.error) setDismissedError(activeSession.error);
          }}
          onTrust={(challenge) => void handleTrustSessionHostKey(challenge)}
        />

        <AlertDialog
          open={!!deleteTarget}
          onOpenChange={(o) => !o && setDeleteTarget(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <Trans>删除主机</Trans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <Trans>确定删除主机 “{value}”？此操作不可撤销。</Trans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <Trans>取消</Trans>
              </AlertDialogCancel>
              <AlertDialogAction
                variant={liquid ? "default" : "destructive"}
                onClick={confirmDelete}
              >
                <Trans>删除</Trans>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </SshSftpMaterial>
  );
}

export default withLiquidPage(SshSftpTool);
