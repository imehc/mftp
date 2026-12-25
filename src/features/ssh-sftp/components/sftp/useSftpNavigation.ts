import {
  CancelledError,
  type Query,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import {
  type LoadingAction,
  normalizeRemotePath,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import {
  directoryQuery,
  isSessionDirectoryQuery,
} from "~/features/ssh-sftp/queries";
import { toIpcError } from "~/lib/errors";
import * as ipc from "~/lib/ipc";
import { useHostsStore } from "~/store/hosts";
import type { AppError, Session } from "~/types";

export function useSftpNavigation(session: Session, visible = true) {
  const sessionId = session.id;
  const [cwd, setCwd] = useState<string | null>(null);
  const client = useQueryClient();
  const directory = useQuery({
    ...directoryQuery(sessionId, cwd ?? "/"),
    enabled: false,
  });
  const entries = directory.data ?? [];
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const failedPathRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingAction, setLoadingAction] = useState<LoadingAction | null>(
    null,
  );
  // 目录读取的代数：慢请求晚到时不能覆盖用户刚刚选择的新目录。
  const generation = useRef(0);
  const mounted = useRef(true);
  const cwdRef = useRef<string | null>(null);
  const pendingPathRef = useRef<string | null>(null);
  const pendingActionRef = useRef<LoadingAction | null>(null);
  const wasVisibleRef = useRef(visible);

  const load = async (path: string, action: LoadingAction = "list") => {
    if (!mounted.current) return;
    const normalized = normalizeRemotePath(path);
    const current = ++generation.current;
    pendingPathRef.current = normalized;
    pendingActionRef.current = action;
    failedPathRef.current = null;
    setLoadError(null);
    setLoading(true);
    setLoadingAction(action);
    let cancelled = false;
    try {
      await client.query(directoryQuery(sessionId, normalized));
      if (generation.current !== current) return;
      cwdRef.current = normalized;
      setCwd(normalized);
    } catch (e) {
      // 写操作触发 cancelQueries 后紧跟 invalidateQueries 重读；保留目标路径且不误报错误。
      if (e instanceof CancelledError) {
        cancelled = true;
        return;
      }
      if (generation.current === current) {
        failedPathRef.current = normalized;
        setLoadError(toIpcError(e).payload);
      }
    } finally {
      if (generation.current === current) {
        if (!cancelled) {
          pendingPathRef.current = null;
          pendingActionRef.current = null;
        }
        setLoading(false);
        setLoadingAction(null);
      }
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      // 卸载后晚到的读取结果不再写回页面状态。
      mounted.current = false;
      pendingPathRef.current = null;
      pendingActionRef.current = null;
      generation.current += 1;
    };
  }, []);

  // 写操作统一经 runSftpWrite 失效查询；禁用观察者须在此主动补读当前可见目录。
  const refreshOnInvalidate = useEffectEvent((query: Query) => {
    if (!mounted.current || !visible || session.status !== "connected") return;
    const activePath = pendingPathRef.current ?? cwdRef.current;
    if (!activePath || !isSessionDirectoryQuery(query, sessionId, activePath))
      return;
    const action = pendingPathRef.current
      ? (pendingActionRef.current ?? "list")
      : "refresh";
    void load(activePath, action);
  });

  useEffect(() => {
    return client.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "invalidate") {
        refreshOnInvalidate(event.query);
      }
    });
  }, [client]);

  // 面板在终端/监控/其他标签间以 display:none 保活，切回文件视图时自动同步最新目录。
  const refreshOnVisible = useEffectEvent(() => {
    if (!mounted.current || session.status !== "connected") return;
    const target = pendingPathRef.current ?? cwdRef.current;
    if (!target) return;
    const action = pendingPathRef.current
      ? (pendingActionRef.current ?? "list")
      : "refresh";
    void load(target, action);
  });

  useEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = visible;
    if (!wasVisible && visible) refreshOnVisible();
  }, [visible]);

  // load 与 goHome / 调用方共享；通过 effect event 读取最新闭包，
  // 使仅挂载时的导航 effect 不会在重渲染时重跑。
  const loadInEffect = useEffectEvent(load);
  useEffect(() => {
    let cancelled = false;
    const current = ++generation.current;
    (async () => {
      failedPathRef.current = null;
      setLoadError(null);
      setLoading(true);
      setLoadingAction("list");
      try {
        const host = useHostsStore
          .getState()
          .hosts.find((item) => item.id === session.hostId);
        const start = await ipc.sftpStartDir(sessionId, host?.defaultPath);
        if (!cancelled && generation.current === current)
          await loadInEffect(start);
      } catch (e) {
        if (!cancelled && generation.current === current) {
          setLoadError(toIpcError(e).payload);
          setLoading(false);
          setLoadingAction(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, session.hostId]);

  async function goHome() {
    // 主目录解析也属于导航请求，不能覆盖后发目录或卸载后的状态。
    if (!mounted.current) return;
    const current = ++generation.current;
    failedPathRef.current = null;
    setLoadError(null);
    setLoading(true);
    setLoadingAction("home");
    try {
      const home = await ipc.sftpHome(sessionId);
      if (generation.current !== current) return;
      await load(home, "home");
    } catch (e) {
      if (generation.current !== current) return;
      setLoadError(toIpcError(e).payload);
      setLoading(false);
      setLoadingAction(null);
    }
  }

  function retryLoad() {
    const failedPath = failedPathRef.current;
    return failedPath === null ? goHome() : load(failedPath, "refresh");
  }

  return {
    cwd,
    entries,
    loading,
    loadingAction,
    loadError,
    load,
    goHome,
    retryLoad,
  };
}
