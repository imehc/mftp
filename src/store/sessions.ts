import { create } from "zustand";

import { forgetSessionQueries } from "~/features/ssh-sftp/queries";
import { toIpcError } from "~/lib/errors";
import * as ipc from "~/lib/ipc";
import type { Host, Session } from "~/types";

let counter = 0;
const nextTabId = () => `tab-${++counter}`;

interface SessionsState {
  sessions: Session[];
  activeId: string | null;
  /** 为某个主机打开一个新的会话标签页，可选指定连接成功后进入的视图。 */
  openSession: (
    host: Host,
    passphrase?: string,
    initialView?: Session["view"],
  ) => Promise<string>;
  closeSession: (tabId: string) => Promise<void>;
  setActive: (tabId: string) => void;
  setView: (tabId: string, view: Session["view"]) => void;
  patch: (tabId: string, patch: Partial<Session>) => void;
}

export const useSessionsStore = create<SessionsState>((set, get) => ({
  sessions: [],
  activeId: null,

  async openSession(host, passphrase, initialView) {
    const existing = get().sessions.find(
      (s) =>
        s.hostId === host.id &&
        (s.status === "connecting" || s.status === "connected"),
    );
    if (existing) {
      set({ activeId: existing.id });
      if (initialView && existing.status === "connected") {
        get().patch(existing.id, { view: initialView });
      }
      return existing.id;
    }

    const tabId = nextTabId();
    // 乐观地先添加一个连接中（connecting）状态的标签页。
    const draft: Session = {
      id: tabId,
      hostId: host.id,
      title: host.label,
      status: "connecting",
      view: "terminal",
    };
    set({ sessions: [...get().sessions, draft], activeId: tabId });

    try {
      const sessionId = await ipc.sshConnect(host.id, passphrase);
      const current = get().sessions.find((s) => s.id === tabId);
      if (!current) {
        await ipc.sshDisconnect(sessionId).catch(() => undefined);
        return sessionId;
      }
      const duplicate = get().sessions.find(
        (s) =>
          s.id !== tabId &&
          s.hostId === host.id &&
          (s.status === "connecting" || s.status === "connected"),
      );
      if (duplicate) {
        await ipc.sshDisconnect(sessionId).catch(() => undefined);
        set({
          sessions: get().sessions.filter((s) => s.id !== tabId),
          activeId: duplicate.id,
        });
        return duplicate.id;
      }
      get().patch(tabId, {
        id: sessionId,
        status: "connecting",
        ...(initialView ? { view: initialView } : {}),
      });
      // 若 activeId 仍指向草稿，则重新指向真实会话 id。
      if (get().activeId === tabId) set({ activeId: sessionId });
      return sessionId;
    } catch (e) {
      get().patch(tabId, { status: "error", error: toIpcError(e).payload });
      throw e;
    }
  },

  async closeSession(tabId) {
    const s = get().sessions.find((x) => x.id === tabId);
    if (s && s.status !== "error" && !s.id.startsWith("tab-")) {
      try {
        await ipc.sshDisconnect(s.id);
      } catch {
        /* 忽略该错误 */
      }
    }
    const remaining = get().sessions.filter((x) => x.id !== tabId);
    let activeId = get().activeId;
    if (activeId === tabId) {
      activeId = remaining.length ? remaining[remaining.length - 1].id : null;
    }
    set({ sessions: remaining, activeId });
    if (s) forgetSessionQueries(s.id);
  },

  setActive(tabId) {
    set({ activeId: tabId });
  },

  setView(tabId, view) {
    get().patch(tabId, { view });
  },

  patch(tabId, patch) {
    set({
      sessions: get().sessions.map((s) =>
        s.id === tabId ? { ...s, ...patch } : s,
      ),
    });
  },
}));
