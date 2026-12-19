import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  LoaderCircle,
  RefreshCw,
  ScrollText,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import PassphrasePrompt from "~/features/ssh-sftp/components/hosts/PassphrasePrompt";
import { acquireTerminal } from "~/features/ssh-sftp/runtime/terminalRuntime";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useHostsStore } from "~/store/hosts";
import { useSessionsStore } from "~/store/sessions";
import type { Session } from "~/types";

import MobileTerminalKeyBar from "./MobileTerminalKeyBar";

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
  const desktop = useDesktopLayout();
  const containerRef = useRef<HTMLDivElement>(null);
  const [shellOpening, setShellOpening] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [askPassphrase, setAskPassphrase] = useState(false);
  const hosts = useHostsStore((state) => state.hosts);
  const keys = useHostsStore((state) => state.keys);
  const closeSession = useSessionsStore((state) => state.closeSession);
  const openSession = useSessionsStore((state) => state.openSession);
  const hasBackendSession = !session.id.startsWith("tab-");
  const matchedHost = hosts.find((host) => host.id === session.hostId);

  const isError = session.status === "error";

  useEffect(() => {
    if (isError) return;
    const element = containerRef.current;
    if (!element) return;
    return acquireTerminal(session.id, element, setShellOpening);
  }, [session.id, isError]);

  async function doReconnect(passphrase?: string) {
    if (!matchedHost || reconnecting) return;
    setReconnecting(true);
    try {
      await closeSession(session.id);
      await openSession(matchedHost, passphrase);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setReconnecting(false);
    }
  }

  function handleReconnect() {
    if (!matchedHost || reconnecting) return;
    if (matchedHost.authType === "key") {
      const key = keys.find((item) => item.id === matchedHost.keyId);
      if (key?.hasPassphrase) {
        setAskPassphrase(true);
        return;
      }
    }
    void doReconnect();
  }

  const passphraseDialog = (
    <PassphrasePrompt
      host={askPassphrase ? (matchedHost ?? null) : null}
      onClose={() => setAskPassphrase(false)}
      onSubmit={(passphrase) => {
        setAskPassphrase(false);
        void doReconnect(passphrase);
      }}
    />
  );

  if (session.status === "connecting" && !hasBackendSession) {
    const sessionTitle = session.title;
    return (
      <div className="flex h-full items-center justify-center p-6">
        <StateView
          kind="loading"
          title={<Trans>正在连接 {sessionTitle}…</Trans>}
        />
      </div>
    );
  }

  if (session.status === "error") {
    return (
      <>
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
                  onClick={handleReconnect}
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
        {passphraseDialog}
      </>
    );
  }

  return (
    <div className="bg-terminal relative flex h-full w-full flex-col">
      {session.status === "closed" ? (
        <div className="bg-background/95 border-border/80 shrink-0 border-b px-3 py-2">
          <InlineErrorBanner
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                {matchedHost ? (
                  <Button
                    variant="soft"
                    size="xs"
                    disabled={reconnecting}
                    onClick={handleReconnect}
                  >
                    {desktop || reconnecting ? (
                      <RefreshCw
                        data-icon="inline-start"
                        className={
                          reconnecting ? "motion-safe:animate-spin" : undefined
                        }
                      />
                    ) : null}
                    <Trans>重新连接</Trans>
                  </Button>
                ) : null}
                <Button variant="ghost" size="xs" asChild>
                  <Link to="/activity" search={{ tab: "logs" }}>
                    {desktop ? <ScrollText data-icon="inline-start" /> : null}
                    <Trans>查看诊断日志</Trans>
                  </Link>
                </Button>
              </div>
            }
          >
            <Trans>SSH 会话已断开</Trans>
          </InlineErrorBanner>
        </div>
      ) : null}
      <div className="relative min-h-0 flex-1">
        <div ref={containerRef} className="h-full w-full p-1" />
        {session.status === "connecting" || shellOpening ? (
          <div
            role="status"
            className="bg-background/70 absolute inset-0 flex items-center justify-center backdrop-blur-[1px]"
          >
            <div className="border-border/80 bg-popover text-popover-foreground flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-md">
              <LoaderCircle className="text-muted-foreground size-4 motion-safe:animate-spin" />
              <Trans>正在打开终端…</Trans>
            </div>
          </div>
        ) : null}
      </div>
      {session.status === "connected" && !shellOpening ? (
        <MobileTerminalKeyBar sessionId={session.id} />
      ) : (
        <div className="hidden shrink-0 pb-[max(0.25rem,var(--safe-bottom,0px))] max-md:block pointer-coarse:block" />
      )}
      {passphraseDialog}
    </div>
  );
}
