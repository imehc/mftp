import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  LoaderCircle,
  RefreshCw,
  ScrollText,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { acquireTerminal } from "~/features/ssh-sftp/runtime/terminalRuntime";
import { describeError } from "~/lib/errors";
import { useHostsStore } from "~/store/hosts";
import { useSessionsStore } from "~/store/sessions";
import type { Session } from "~/types";

interface Props {
  session: Session;
}

/**
 * 终端视图：只负责把运行期持有的 xterm 槽位挂到页面上。
 *
 * 实例创建、shell 打开、数据订阅都在 `terminalRuntime` 里按会话持有，
 * 因此切页/重挂载不会重建终端，也不会漏掉离开期间的输出。
 */
export default function Terminal({ session }: Props) {
  const { t } = useLingui();
  const containerRef = useRef<HTMLDivElement>(null);
  const [shellOpening, setShellOpening] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const hosts = useHostsStore((state) => state.hosts);
  const closeSession = useSessionsStore((state) => state.closeSession);
  const openSession = useSessionsStore((state) => state.openSession);
  const hasBackendSession = !session.id.startsWith("tab-");
  const matchedHost = hosts.find((host) => host.id === session.hostId);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    return acquireTerminal(session.id, element, setShellOpening);
  }, [session.id]);

  async function handleReconnect() {
    if (!matchedHost || reconnecting) return;
    setReconnecting(true);
    try {
      await closeSession(session.id);
      await openSession(matchedHost);
    } finally {
      setReconnecting(false);
    }
  }

  if (session.status === "connecting" && !hasBackendSession) {
    const sessionTitle = session.title;
    return (
      <div
        role="status"
        className="text-muted-foreground flex h-full items-center justify-center gap-2 text-sm"
      >
        <LoaderCircle className="size-4 motion-safe:animate-spin" />
        <span>
          <Trans>正在连接 {sessionTitle}…</Trans>
        </span>
      </div>
    );
  }

  if (session.status === "error") {
    return (
      <StateView
        kind="error"
        className="h-full"
        icon={<TriangleAlert className="size-4" />}
        title={<Trans>连接失败</Trans>}
        description={
          session.error ? describeError(session.error, t) : undefined
        }
        action={
          <>
            {matchedHost ? (
              <Button
                variant="soft"
                size="sm"
                disabled={reconnecting}
                onClick={() => void handleReconnect()}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={
                    reconnecting ? "motion-safe:animate-spin" : undefined
                  }
                />
                <Trans>重新连接</Trans>
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" asChild>
              <Link to="/activity" search={{ tab: "logs" }}>
                <ScrollText data-icon="inline-start" />
                <Trans>查看诊断日志</Trans>
              </Link>
            </Button>
          </>
        }
      />
    );
  }

  return (
    <div className="bg-terminal relative flex h-full w-full flex-col">
      {session.status === "closed" ? (
        <div
          role="alert"
          className="border-border bg-destructive/12 text-destructive flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
        >
          <span>
            <Trans>SSH 会话已断开</Trans>
          </span>
          <div className="flex items-center gap-1.5">
            {matchedHost ? (
              <Button
                variant="soft"
                size="xs"
                disabled={reconnecting}
                onClick={() => void handleReconnect()}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={
                    reconnecting ? "motion-safe:animate-spin" : undefined
                  }
                />
                <Trans>重新连接</Trans>
              </Button>
            ) : null}
            <Button variant="ghost" size="xs" asChild>
              <Link to="/activity" search={{ tab: "logs" }}>
                <ScrollText data-icon="inline-start" />
                <Trans>查看诊断日志</Trans>
              </Link>
            </Button>
          </div>
        </div>
      ) : null}
      <div className="relative min-h-0 flex-1">
        <div ref={containerRef} className="h-full w-full p-1" />
        {session.status === "connecting" || shellOpening ? (
          <div
            role="status"
            className="bg-background/70 absolute inset-0 flex items-center justify-center backdrop-blur-[1px]"
          >
            <div className="border-border bg-popover text-popover-foreground flex items-center gap-2 rounded-md border px-3 py-2 text-sm shadow-sm">
              <LoaderCircle className="text-muted-foreground size-4 motion-safe:animate-spin" />
              <Trans>正在打开终端…</Trans>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
