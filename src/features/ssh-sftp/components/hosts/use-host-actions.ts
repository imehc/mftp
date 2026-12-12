import { useLingui } from "@lingui/react/macro";
import { isTauri } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useState } from "react";
import { toast } from "sonner";

import { describeError } from "~/lib/errors";
import { useHostsStore } from "~/store/hosts";
import { useSessionsStore } from "~/store/sessions";
import type { Host, Session } from "~/types";

export function formatHostTarget(host: Host): string {
  const target = `${host.host}:${host.port}`;
  return host.username ? `${host.username}@${target}` : target;
}

export async function copyPlainText(text: string): Promise<void> {
  if (isTauri()) {
    await writeText(text);
  } else {
    await navigator.clipboard.writeText(text);
  }
}

export function useHostActions(singleSession: boolean) {
  const { t } = useLingui();
  const keys = useHostsStore((s) => s.keys);
  const deleteHost = useHostsStore((s) => s.deleteHost);
  const reorderHosts = useHostsStore((s) => s.reorderHosts);
  const openSession = useSessionsStore((s) => s.openSession);
  const closeSession = useSessionsStore((s) => s.closeSession);
  const setActive = useSessionsStore((s) => s.setActive);
  const setView = useSessionsStore((s) => s.setView);
  const sessions = useSessionsStore((s) => s.sessions);
  const activeId = useSessionsStore((s) => s.activeId);
  const [pendingConnect, setPendingConnect] = useState<{
    host: Host;
    view?: Session["view"];
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Host | null>(null);
  const [disconnecting, setDisconnecting] = useState<Set<string>>(
    () => new Set(),
  );

  // 优先映射活跃/连接中的会话，其次展示该主机最近的错误或已断开会话，便于行内状态反馈。
  const sessionByHost = (() => {
    const map = new Map<string, Session>();
    for (const session of sessions) {
      const prev = map.get(session.hostId);
      const isLive =
        session.status === "connecting" || session.status === "connected";
      const prevLive =
        prev?.status === "connecting" || prev?.status === "connected";
      if (!prev || (isLive && !prevLive)) {
        map.set(session.hostId, session);
      }
    }
    return map;
  })();

  async function openConnection(
    host: Host,
    passphrase?: string,
    initialView?: Session["view"],
  ) {
    if (singleSession) {
      // 移动工作区只保留当前连接，切换主机时先释放旧终端和文件任务。
      const others = useSessionsStore
        .getState()
        .sessions.filter((session) => session.hostId !== host.id);
      for (const session of others) {
        await closeSession(session.id);
      }
    }
    // 如果该主机之前残留了 error / closed 的死标签，重新连接时先清理掉再建立新会话。
    const stale = useSessionsStore
      .getState()
      .sessions.filter(
        (session) =>
          session.hostId === host.id &&
          (session.status === "error" || session.status === "closed"),
      );
    for (const session of stale) {
      await closeSession(session.id);
    }
    return openSession(host, passphrase, initialView);
  }

  async function connect(host: Host, initialView?: Session["view"]) {
    const existing = sessionByHost.get(host.id);
    if (
      existing &&
      (existing.status === "connecting" || existing.status === "connected")
    ) {
      setActive(existing.id);
      if (initialView && existing.status === "connected") {
        setView(existing.id, initialView);
      }
      return;
    }
    // 带口令的密钥需要先让用户输入口令才能连接。
    if (host.authType === "key") {
      const key = keys.find((k) => k.id === host.keyId);
      if (key?.hasPassphrase) {
        setPendingConnect({ host, view: initialView });
        return;
      }
    }
    try {
      await openConnection(host, undefined, initialView);
    } catch (e) {
      toast.error(describeError(e, t));
    }
  }

  async function disconnect(host: Host) {
    const session = sessionByHost.get(host.id);
    if (!session) return;
    setDisconnecting((current) => new Set(current).add(host.id));
    try {
      await closeSession(session.id);
      const hostLabel = host.label;
      toast.success(t`已断开 ${hostLabel}`);
    } catch (e) {
      toast.error(describeError(e, t));
    } finally {
      setDisconnecting((current) => {
        const next = new Set(current);
        next.delete(host.id);
        return next;
      });
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const name = deleteTarget.label;
    try {
      await deleteHost(deleteTarget.id);
      toast.success(t`已删除主机 ${name}`);
    } catch (e) {
      toast.error(describeError(e, t));
    } finally {
      setDeleteTarget(null);
    }
  }

  async function reorder(ids: string[]) {
    try {
      await reorderHosts(ids);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  async function submitPassphrase(passphrase: string) {
    const target = pendingConnect;
    setPendingConnect(null);
    if (target) {
      try {
        await openConnection(target.host, passphrase, target.view);
      } catch (e) {
        toast.error(describeError(e, t));
      }
    }
  }

  async function copyAddress(host: Host) {
    try {
      await copyPlainText(formatHostTarget(host));
      toast.success(t`已复制`);
    } catch (e) {
      toast.error(describeError(e, t));
    }
  }

  return {
    activeId,
    sessionByHost,
    pendingHost: pendingConnect?.host ?? null,
    setPendingHost: (host: Host | null) =>
      setPendingConnect(host ? { host } : null),
    deleteTarget,
    setDeleteTarget,
    disconnecting,
    connect,
    disconnect,
    confirmDelete,
    reorder,
    submitPassphrase,
    copyAddress,
  };
}
