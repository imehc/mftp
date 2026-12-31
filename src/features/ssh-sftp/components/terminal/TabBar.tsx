import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Activity,
  Folder,
  PanelLeft,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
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
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "~/components/ui/context-menu";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { describeError } from "~/lib/errors";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSessionsStore } from "~/store/sessions";
import { useSettingsStore } from "~/store/settings";
import type { Session } from "~/types";

const statusClassNames: Record<Session["status"], string> = {
  connecting: "bg-warning motion-safe:animate-pulse",
  connected: "bg-success",
  closed: "bg-muted-foreground/50",
  error: "bg-destructive",
};

function SessionStatus({ session }: { session: Session }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        statusClassNames[session.status],
      )}
    />
  );
}

function SessionTitle({ title }: { title: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => {
      element.toggleAttribute(
        "data-overflow",
        element.scrollWidth > element.clientWidth + 1,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [title]);
  return (
    <span ref={ref} data-ssh-session-title="" className="min-w-0 truncate">
      {title}
    </span>
  );
}

function ViewTabs({
  active,
  onViewChange,
}: {
  active: Session;
  onViewChange: (view: Session["view"]) => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const ready = active.status === "connected";
  return (
    <Tabs
      value={active.view}
      onValueChange={(view) => onViewChange(view as Session["view"])}
      className="min-w-0"
    >
      <TabsList
        size={liquid ? "md" : undefined}
        aria-label={t`连接视图`}
        className="h-7.5 p-0.5"
      >
        <TabsTrigger value="terminal" className="gap-1.5 px-2 text-xs">
          <Terminal aria-hidden className="hidden size-3.5 md:inline" />
          <Trans>终端</Trans>
        </TabsTrigger>
        <TabsTrigger
          value="sftp"
          disabled={!ready}
          title={!ready ? t`连接成功后可用` : undefined}
          className="gap-1.5 px-2 text-xs"
        >
          <Folder aria-hidden className="hidden size-3.5 md:inline" />
          <Trans>文件</Trans>
        </TabsTrigger>
        <TabsTrigger
          value="monitor"
          disabled={!ready}
          title={!ready ? t`连接成功后可用` : undefined}
          className="gap-1.5 px-2 text-xs"
        >
          <Activity aria-hidden className="hidden size-3.5 md:inline" />
          <Trans>监控</Trans>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

function MobileSessionLabel({
  active,
  sessionCount,
  statusLabels,
  closing,
  onHosts,
  onClose,
}: {
  active: Session;
  sessionCount: number;
  statusLabels: Record<Session["status"], string>;
  closing: boolean;
  onHosts: () => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");

  const [confirmClose, setConfirmClose] = useState(false);
  const needsConfirm =
    active.status === "connected" || active.status === "connecting";

  return (
    <>
      <div
        className="flex min-w-0 flex-1 items-center gap-1"
        title={`${active.title} · ${statusLabels[active.status]}`}
      >
        <button
          type="button"
          onClick={onHosts}
          aria-label={t`打开主机列表`}
          className="hover:bg-accent/60 active:bg-accent focus-visible:ring-ring flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 text-left transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2"
        >
          <SessionStatus session={active} />
          <span className="min-w-0 truncate text-xs font-medium">
            {active.title}
          </span>
          {sessionCount > 1 ? (
            <span className="bg-muted text-muted-foreground shrink-0 rounded px-1 font-mono text-[10px] tabular-nums">
              {sessionCount}
            </span>
          ) : null}
          <span className="sr-only">{statusLabels[active.status]}</span>
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t`关闭连接`}
          disabled={closing}
          onClick={() => {
            if (needsConfirm) setConfirmClose(true);
            else onClose();
          }}
        >
          <X />
        </Button>
      </div>
      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>关闭连接</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>{active.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              onClick={() => {
                setConfirmClose(false);
                onClose();
              }}
            >
              <Trans>关闭连接</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function DesktopSessionTabs({
  sessions,
  activeId,
  statusLabels,
  closingId,
  onHosts,
  onSelect,
  onClose,
  onCloseOthers,
}: {
  sessions: Session[];
  activeId: string;
  statusLabels: Record<Session["status"], string>;
  closingId: string | null;
  onHosts: () => void;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onCloseOthers: (keepId: string) => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const SessionTrigger = liquid ? TabsPrimitive.Trigger : TabsTrigger;
  return (
    <Tabs
      data-ssh-session-navigation=""
      value={activeId}
      onValueChange={onSelect}
      className="min-w-0 flex-1"
    >
      <TabsList
        data-ssh-session-list=""
        variant={liquid ? "line" : "default"}
        aria-label={t`已打开的连接`}
        className="h-7.5 w-full min-w-0 justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-0 pointer-coarse:h-auto"
      >
        {sessions.map((session) => (
          <ContextMenu key={session.id}>
            <ContextMenuTrigger asChild>
              <div
                data-ssh-session-item=""
                data-active={session.id === activeId || undefined}
                onAuxClick={(event) => {
                  if (event.button === 1 && closingId === null) {
                    event.preventDefault();
                    onClose(session.id);
                  }
                }}
                className="group/session data-active:border-border/80 data-active:bg-background hover:bg-accent/60 flex h-7.5 w-fit max-w-56 min-w-32 flex-none items-center rounded-md border border-transparent transition-colors data-active:shadow-xs pointer-coarse:h-10"
              >
                {liquid && session.id === activeId ? (
                  <MaterialLayer variant="selection" />
                ) : null}
                <SessionTrigger
                  data-slot="tabs-trigger"
                  value={session.id}
                  title={`${session.title} · ${statusLabels[session.status]}`}
                  className="text-muted-foreground data-[state=active]:text-foreground h-7.5 min-w-0 flex-auto justify-start gap-1.5 bg-transparent px-2 pr-0.5 text-xs data-[state=active]:bg-transparent data-[state=active]:shadow-none pointer-coarse:h-10"
                >
                  <SessionStatus session={session} />
                  {liquid ? (
                    <SessionTitle title={session.title} />
                  ) : (
                    <span className="min-w-0 truncate">{session.title}</span>
                  )}
                </SessionTrigger>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  data-active={session.id === activeId || undefined}
                  className="pointer-events-none mr-1 size-5 shrink-0 rounded-md opacity-0 group-hover/session:pointer-events-auto group-hover/session:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 data-active:pointer-events-auto data-active:opacity-100 motion-safe:transition-opacity pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"
                  aria-label={t`关闭连接`}
                  tabIndex={session.id === activeId ? 0 : -1}
                  disabled={closingId !== null}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose(session.id);
                  }}
                >
                  <X />
                </Button>
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="min-w-36">
              <ContextMenuItem onSelect={onHosts}>
                <PanelLeft />
                {t`打开主机列表`}
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                variant="destructive"
                disabled={closingId !== null}
                onSelect={() => onClose(session.id)}
              >
                <X />
                {t`关闭连接`}
              </ContextMenuItem>
              {sessions.length > 1 ? (
                <ContextMenuItem
                  variant="destructive"
                  disabled={closingId !== null}
                  onSelect={() => onCloseOthers(session.id)}
                >
                  <XCircle />
                  {t`关闭其他连接`}
                </ContextMenuItem>
              ) : null}
            </ContextMenuContent>
          </ContextMenu>
        ))}
      </TabsList>
    </Tabs>
  );
}

export default function TabBar({
  onHosts,
  showOpenHostsAction = false,
}: {
  onHosts: () => void;
  showOpenHostsAction?: boolean;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const desktop = useDesktopLayout();
  const sessions = useSessionsStore((s) => s.sessions);
  const activeId = useSessionsStore((s) => s.activeId);
  const setActive = useSessionsStore((s) => s.setActive);
  const setView = useSessionsStore((s) => s.setView);
  const closeSession = useSessionsStore((s) => s.closeSession);
  const [closingId, setClosingId] = useState<string | null>(null);
  const active = sessions.find((session) => session.id === activeId);
  if (!active) return null;

  const statusLabels = {
    connecting: t`连接中`,
    connected: t`已连接`,
    closed: t`已断开`,
    error: t`失败`,
  };

  async function handleClose(id: string) {
    setClosingId(id);
    try {
      await closeSession(id);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setClosingId(null);
    }
  }

  async function handleCloseOthers(keepId: string) {
    const others = sessions.filter((item) => item.id !== keepId);
    setClosingId(keepId);
    try {
      for (const item of others) {
        await closeSession(item.id);
      }
      setActive(keepId);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setClosingId(null);
    }
  }

  return (
    <div
      data-ssh-session-bar=""
      data-window-toolbar={liquid && isDesktopPlatform() ? "" : undefined}
      data-desktop={desktop || undefined}
      data-material-paint-region=""
      className={cn(
        "border-border/80 flex min-h-10 min-w-0 shrink-0 items-center gap-2 border-b px-2.5 py-1 md:py-0",
        desktop && "bg-canvas/45",
      )}
    >
      {liquid && showOpenHostsAction ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t`打开主机列表`}
          onClick={onHosts}
        >
          <PanelLeft />
        </Button>
      ) : null}
      {desktop ? (
        <DesktopSessionTabs
          sessions={sessions}
          activeId={active.id}
          statusLabels={statusLabels}
          closingId={closingId}
          onHosts={onHosts}
          onSelect={setActive}
          onClose={(id) => void handleClose(id)}
          onCloseOthers={(id) => void handleCloseOthers(id)}
        />
      ) : (
        <MobileSessionLabel
          active={active}
          sessionCount={sessions.length}
          statusLabels={statusLabels}
          closing={closingId !== null}
          onHosts={onHosts}
          onClose={() => void handleClose(active.id)}
        />
      )}
      <div
        data-ssh-session-views=""
        className="ml-auto flex shrink-0 items-center gap-1"
      >
        <ViewTabs
          active={active}
          onViewChange={(view) => setView(active.id, view)}
        />
      </div>
    </div>
  );
}
