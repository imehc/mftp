import type { AimGuide } from "../render/guides";
import type { BallState } from "../types";
import { type EquipmentId } from "./equipment";
/** 每个对局/预览拥有自己的 worker，结束时终止计算并兑现所有等待；开局阶段可预热一个待命 worker 消除开始卡顿。 */
import type { ShotParams, ShotSimResult } from "./physics";

export type ShotSimulator = (
  balls: readonly BallState[],
  shot: ShotParams,
) => ShotSimResult | Promise<ShotSimResult>;

export interface SimulationRequest {
  id: number;
  kind: "shot" | "preview";
  equipmentId: EquipmentId;
  balls: readonly BallState[];
  shot: ShotParams;
}

/** ready 只等物理引擎初始化，不带球位与击球参数；失败后可重试。 */
export interface SimulationReadyRequest {
  id: number;
  kind: "ready";
}

export type SimulationResponse =
  | { id: number; result: ShotSimResult | AimGuide | null }
  | { id: number; error: string };

interface StandbyWorker {
  worker: Worker;
  ready: Promise<void>;
  settled: boolean;
  failed: boolean;
  adopted: boolean;
}

let standby: StandbyWorker | null = null;

/** 进入台球页后在后台预热物理引擎 worker，避免点击「开始对局」时出现加载白屏。 */
export function warmSimulationWorker(): Promise<void> {
  if (typeof Worker === "undefined") return Promise.resolve();
  if (standby && !standby.failed) return standby.ready;
  releaseWarmWorker();
  const worker = new Worker(
    new URL("./simulation.worker.ts", import.meta.url),
    { type: "module" },
  );
  const slot: StandbyWorker = {
    worker,
    ready: Promise.resolve(),
    settled: false,
    failed: false,
    adopted: false,
  };
  slot.ready = new Promise<void>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<SimulationResponse>) => {
      if (data.id !== 0) return;
      slot.settled = true;
      if ("error" in data) {
        slot.failed = true;
        reject(new Error(data.error));
      } else {
        resolve();
      }
    };
    worker.onerror = () => {
      slot.settled = true;
      slot.failed = true;
      worker.terminate();
      if (standby === slot) standby = null;
      reject(new Error("billiards: simulation worker failed"));
    };
    try {
      worker.postMessage({
        id: 0,
        kind: "ready",
      } satisfies SimulationReadyRequest);
    } catch (error) {
      slot.settled = true;
      slot.failed = true;
      worker.terminate();
      if (standby === slot) standby = null;
      reject(
        error instanceof Error
          ? error
          : new Error("billiards: simulation request failed"),
      );
    }
  });
  // 防止预热失败未被消费时触发未处理拒绝。
  slot.ready.catch(() => {});
  standby = slot;
  return slot.ready;
}

/** 离开台球页时释放尚未被对局接管的预热 worker。 */
export function releaseWarmWorker(): void {
  if (!standby) return;
  const current = standby;
  standby = null;
  if (!current.adopted) current.worker.terminate();
}

export function createSimulationClient(
  equipmentId: EquipmentId = "chinese-eight",
) {
  let warmSlot: StandbyWorker | null = null;
  if (standby && !standby.failed) {
    warmSlot = standby;
    warmSlot.adopted = true;
    standby = null;
  }

  const worker =
    warmSlot?.worker ??
    new Worker(new URL("./simulation.worker.ts", import.meta.url), {
      type: "module",
    });
  let nextId = warmSlot ? 1 : 0;
  let warmReadyUsed = false;
  let disposed = false;
  const pending = new Map<
    number,
    {
      resolve(value: ShotSimResult | AimGuide | null): void;
      reject(error: Error): void;
    }
  >();

  const fail = (error: Error) => {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };

  const prevOnMessage = warmSlot && !warmSlot.settled ? worker.onmessage : null;
  const prevOnError = warmSlot && !warmSlot.settled ? worker.onerror : null;

  worker.onmessage = (event: MessageEvent<SimulationResponse>) => {
    const { data } = event;
    if (data.id === 0 && prevOnMessage) {
      prevOnMessage.call(worker, event);
    }
    const request = pending.get(data.id);
    pending.delete(data.id);
    if ("error" in data) request?.reject(new Error(data.error));
    else request?.resolve(data.result);
  };
  worker.onerror = (event) => {
    if (prevOnError) prevOnError.call(worker, event);
    disposed = true;
    worker.terminate();
    fail(new Error("billiards: simulation worker failed"));
  };
  const request = (
    kind: SimulationRequest["kind"],
    balls: readonly BallState[],
    shot: ShotParams,
  ) =>
    new Promise<ShotSimResult | AimGuide | null>((resolve, reject) => {
      if (disposed) {
        reject(new DOMException("Disposed", "AbortError"));
        return;
      }
      const id = nextId++;
      pending.set(id, { resolve, reject });
      try {
        worker.postMessage({
          id,
          kind,
          equipmentId,
          balls,
          shot,
        } satisfies SimulationRequest);
      } catch (error) {
        pending.delete(id);
        reject(
          error instanceof Error
            ? error
            : new Error("billiards: simulation request failed"),
        );
      }
    });
  return {
    ready: () => {
      if (disposed)
        return Promise.reject(new DOMException("Disposed", "AbortError"));
      if (warmSlot && !warmReadyUsed && !warmSlot.failed) {
        warmReadyUsed = true;
        return warmSlot.ready;
      }
      return new Promise<void>((resolve, reject) => {
        if (disposed) {
          reject(new DOMException("Disposed", "AbortError"));
          return;
        }
        const id = nextId++;
        pending.set(id, { resolve: () => resolve(), reject });
        try {
          worker.postMessage({
            id,
            kind: "ready",
          } satisfies SimulationReadyRequest);
        } catch (error) {
          pending.delete(id);
          reject(
            error instanceof Error
              ? error
              : new Error("billiards: simulation request failed"),
          );
        }
      });
    },
    shot: (balls: readonly BallState[], shot: ShotParams) =>
      request("shot", balls, shot) as Promise<ShotSimResult>,
    preview: (balls: readonly BallState[], shot: ShotParams) =>
      request("preview", balls, shot) as Promise<AimGuide | null>,
    dispose() {
      disposed = true;
      worker.terminate();
      fail(new DOMException("Disposed", "AbortError"));
    },
  };
}
