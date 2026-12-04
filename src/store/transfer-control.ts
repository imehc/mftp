import { msg } from "@lingui/core/macro";

import type { TransferControlSnapshot } from "~/bindings";
import { translate } from "~/i18n/translate";

import type { TransferState } from "./transfers";

/** 控制事件有独立版本号；迟到事件不能撤销取消或覆盖已经结束的任务。 */
export function projectTransferControl(
  item: TransferState,
  snapshot: TransferControlSnapshot,
): TransferState {
  if (
    item.status !== "running" ||
    snapshot.revision <= (item.controlRevision ?? -1)
  )
    return item;
  const cancelling = item.cancelling || snapshot.cancelling;
  const paused = !cancelling && !snapshot.error && snapshot.paused;
  return {
    ...item,
    controlRevision: snapshot.revision,
    controlUpdatedAt: performance.now(),
    pausable: snapshot.pausable,
    cancelling,
    paused,
    stopping: Boolean(snapshot.error),
    controlError: snapshot.error ?? item.controlError,
    controlPending: snapshot.error ? false : item.controlPending,
    pausedPhase: paused ? (item.pausedPhase ?? item.phase) : undefined,
    phase: snapshot.error
      ? translate(msg`停止失败，等待任务退出`)
      : cancelling
        ? translate(msg`正在取消`)
        : paused
          ? translate(msg`已暂停`)
          : (item.pausedPhase ?? item.phase),
    speed: paused || cancelling || snapshot.error ? null : item.speed,
    updatedAt: paused || item.paused ? performance.now() : item.updatedAt,
  };
}
