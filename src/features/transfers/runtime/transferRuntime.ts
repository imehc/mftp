import { listen } from "@tauri-apps/api/event";

import type { TransferControlSnapshot } from "~/bindings";
import { createBackoffScheduler } from "~/features/transfers/backoff-scheduler";
import { toIpcError } from "~/lib/errors";
import {
  createSubscription,
  type Subscription,
} from "~/lib/event-subscription";
import { TRANSFER_CONTROL, TRANSFER_PROGRESS } from "~/lib/events";
import { sftpTransferStates } from "~/lib/ipc";
import { useTransfersStore } from "~/store/transfers";
import type { TransferProgress } from "~/types";

const FLUSH_MS = 100;

/**
 * 传输进度运行期。
 *
 * 进度事件原先由传输底栏自己监听：底栏没挂载（例如停留在设置页）
 * 时进度就丢了，回到首页只能等下一次事件。这里把监听收到应用运行期，
 * 活动中心只负责展示。
 */

let installed = false;
let subscription: Subscription | null = null;
let reconnect: ReturnType<typeof createBackoffScheduler> | null = null;
let pending = new Map<string, TransferProgress>();
let controlSubscription: Subscription | null = null;
let reconcileTimer: ReturnType<typeof setInterval> | null = null;
let generation = 0;
let reading = false;

let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flush(): void {
  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = null;
  if (pending.size === 0) return;
  const updates = [...pending.values()];
  pending = new Map();
  useTransfersStore.getState().updateProgressBatch(updates);
}

/** 控制事件优先；活动任务每 5 秒补读一次，覆盖事件丢失和订阅恢复。 */
async function reconcile(): Promise<void> {
  if (!installed || reading) return;
  const ids = useTransfersStore
    .getState()
    .transfers.filter((item) => item.status === "running")
    .map((item) => item.id);
  if (ids.length === 0) return;
  const current = generation;
  reading = true;
  try {
    // 后端一次最多读取 256 项，所有活动任务都参与兜底。
    for (let index = 0; index < ids.length; index += 256) {
      const snapshots = await sftpTransferStates(ids.slice(index, index + 256));
      if (!installed || current !== generation) return;
      useTransfersStore.getState().updateControl(snapshots);
    }
  } catch (error) {
    if (installed && current === generation)
      useTransfersStore.getState().setRuntimeError(error);
  } finally {
    if (current === generation) reading = false;
  }
}

function installSubscription(): void {
  if (!installed) return;
  subscription?.dispose();
  controlSubscription?.dispose();
  const current = ++generation;
  reading = false;
  let failed = false;

  const onError = (cause: unknown) => {
    if (current !== generation || !installed || failed) return;
    failed = true;
    useTransfersStore.getState().setRuntimeError(toIpcError(cause));
    reconnect?.schedule();
  };

  subscription = createSubscription(
    () =>
      listen<TransferProgress>(TRANSFER_PROGRESS, (event) => {
        if (current !== generation || !installed) return;
        // 同一任务只保留最新一条，按 100ms 合并写入，避免高频 setState。
        pending.set(event.payload.id, event.payload);
        if (flushTimer === null) flushTimer = setTimeout(flush, FLUSH_MS);
      }),
    { onError },
  );
  controlSubscription = createSubscription(
    () =>
      listen<TransferControlSnapshot>(TRANSFER_CONTROL, (event) => {
        if (current !== generation || !installed) return;
        flush();
        useTransfersStore.getState().updateControl([event.payload]);
      }),
    { onError },
  );
  void Promise.all([subscription.ready, controlSubscription.ready]).then(() => {
    if (current !== generation || !installed || failed) return;
    reconnect?.reset();
    if (useTransfersStore.getState().runtimeError)
      useTransfersStore.getState().setRuntimeError(null);
    void reconcile();
  });
}

/** 订阅失败后由面板触发的立即重连。 */
export function retryTransferRuntime(): void {
  if (!installed) return;
  reconnect?.reset();
  installSubscription();
}

export function installTransferRuntime(): () => void {
  if (installed) return () => undefined;
  installed = true;
  reconnect = createBackoffScheduler(installSubscription, {
    baseMs: 1000,
    maxMs: 30000,
  });
  installSubscription();
  reconcileTimer = setInterval(() => void reconcile(), 5000);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    installed = false;
    generation += 1;
    reading = false;
    if (reconcileTimer !== null) clearInterval(reconcileTimer);
    reconcileTimer = null;
    controlSubscription?.dispose();
    controlSubscription = null;
    reconnect?.stop();
    reconnect = null;
    subscription?.dispose();
    subscription = null;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    pending = new Map();
  };
}
