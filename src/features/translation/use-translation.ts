import { useQuery } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { TranslationRequest } from "~/bindings";
import { toIpcError } from "~/lib/errors";
import {
  listenTranslationEvent,
  TRANSLATION_MODELS_CHANGED,
} from "~/lib/events";
import {
  translationCancel,
  translationDownload,
  translationRemove,
  translationRun,
  translationSelect,
} from "~/lib/ipc";

import { translationSnapshotQuery } from "./queries";

type ErrorSource = "model" | "translation";

export function useTranslation() {
  const [failure, setFailure] = useState<{
    error: unknown;
    source: ErrorSource;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [output, setOutput] = useState("");
  const [resultKey, setResultKey] = useState("");
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const mounted = useRef(false);
  const active = useRef<string | null>(null);
  const activeSource = useRef<ErrorSource>("model");
  const translating = useRef<string | null>(null);
  const discarded = useRef<string | null>(null);
  const snapshotRead = useQuery({
    ...translationSnapshotQuery(),
    refetchInterval: (query) =>
      pending || query.state.data?.task ? 500 : false,
  });
  const snapshot = snapshotRead.data ?? null;
  const taskActive = snapshot?.task != null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const id = translating.current;
      translating.current = null;
      if (id) void translationCancel(id).catch(() => {});
    };
  }, []);

  const onModelChange = useEffectEvent(() => void refresh());
  useEffect(() => {
    if (!isTauri()) return;
    const unsubscribe = listenTranslationEvent(TRANSLATION_MODELS_CHANGED, () =>
      onModelChange(),
    );
    return () => {
      void unsubscribe.then((stop) => stop()).catch(() => {});
    };
  }, []);

  async function refresh(clearError = false) {
    const result = await snapshotRead.refetch();
    if (clearError && !result.error && mounted.current) setFailure(null);
  }

  async function perform(
    action: (id: string) => Promise<void>,
    source: ErrorSource = "model",
  ) {
    // 本窗口同步去重，跨窗口准入由后端裁定，避免旧快照静默丢掉用户的请求。
    if (active.current) return;
    const id = crypto.randomUUID();
    active.current = id;
    activeSource.current = source;
    setPending(true);
    setFailure(null);
    try {
      await action(id);
    } catch (error) {
      if (
        mounted.current &&
        toIpcError(error).payload.code !== "translation:cancelled"
      )
        setFailure({ error, source });
    } finally {
      active.current = null;
      if (mounted.current) {
        setPending(false);
        setStopping(false);
        await refresh();
      }
    }
  }

  function run(request: Omit<TranslationRequest, "requestId">) {
    return perform(async (id) => {
      translating.current = id;
      discarded.current = null;
      setRunning(true);
      setOutput("");
      setCancelled(false);
      setResultKey(JSON.stringify(request));
      let sequence = 0;
      try {
        const text = await translationRun(
          { ...request, requestId: id },
          (event) => {
            // 旧任务、重复序号和卸载后的正文不能写回当前结果。
            if (
              !mounted.current ||
              translating.current !== event.requestId ||
              event.sequence <= sequence
            )
              return;
            sequence = event.sequence;
            setOutput((text) => text + event.text);
          },
        );
        if (mounted.current && translating.current === id) setOutput(text);
      } catch (error) {
        // 因输入清空而取消的任务属于主动丢弃，不标记为“已停止”。
        if (
          mounted.current &&
          toIpcError(error).payload.code === "translation:cancelled" &&
          discarded.current !== id
        )
          setCancelled(true);
        throw error;
      } finally {
        translating.current = null;
        if (mounted.current) setRunning(false);
      }
    }, "translation");
  }

  function clear() {
    setOutput("");
    setResultKey("");
    setCancelled(false);
    if (translating.current) {
      // 丢弃仍在进行的任务输出，并请求取消，避免清空后结果又写回。
      discarded.current = translating.current;
      translating.current = null;
      void stop();
    }
  }

  async function stop() {
    const id = active.current ?? snapshot?.task?.requestId;
    if (!id) return;
    const source = active.current ? activeSource.current : "model";
    setStopping(true);
    try {
      await translationCancel(id);
    } catch (error) {
      if (mounted.current) {
        setFailure({ error, source });
        setStopping(false);
      }
    }
  }

  return {
    snapshot,
    error: failure?.error ?? snapshotRead.error,
    errorSource: failure?.source ?? (snapshotRead.error ? "model" : null),
    output,
    resultKey,
    running,
    stopping,
    cancelled,
    busy: pending || taskActive,
    refresh,
    run,
    clear,
    stop,
    select: (id: string) => perform(() => translationSelect(id)),
    download: (id: string) =>
      perform((requestId) => translationDownload(id, requestId)),
    remove: (id: string) => perform(() => translationRemove(id)),
  };
}
