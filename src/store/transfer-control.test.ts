import { i18n } from "@lingui/core";
import { beforeEach, expect, test } from "vitest";

import type { TransferControlSnapshot } from "~/bindings";
import { transferMetrics } from "~/features/transfers/transfer-metrics";

import { useTransfersStore } from "./transfers";

const snapshot: TransferControlSnapshot = {
  id: "task",
  revision: 1,
  paused: true,
  pausable: true,
  cancelling: false,
  error: null,
};

beforeEach(() => {
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useTransfersStore.setState({ transfers: [] });
  useTransfersStore.getState().start("task", "上传文件");
});

test("暂停回复重复到达不会覆盖原阶段，旧暂停事件不能覆盖继续", () => {
  const store = useTransfersStore.getState();
  store.updateProgressBatch([
    { id: "task", phase: "上传中", transferred: 50, total: 100 },
  ]);
  store.updateControl([snapshot]);
  store.updateControl([{ ...snapshot, revision: 2 }]);
  store.updateControl([{ ...snapshot, paused: false, revision: 4 }]);
  store.updateControl([{ ...snapshot, revision: 3 }]);
  expect(useTransfersStore.getState().transfers[0]).toMatchObject({
    paused: false,
    phase: "上传中",
    controlRevision: 4,
  });
});

test("停止超时保留 worker 占用，真正退出才允许重试", () => {
  const error = {
    kind: "custom" as const,
    code: "sftp:cancel_timed_out",
    message: "timeout",
    args: {},
  };
  const store = useTransfersStore.getState();
  store.markCancelling("task");
  store.updateControl([
    { ...snapshot, paused: false, cancelling: true, error },
  ]);
  expect(useTransfersStore.getState().transfers[0]).toMatchObject({
    status: "running",
    stopping: true,
    controlError: error,
  });
  store.finish("task", "error", error);
  store.updateControl([{ ...snapshot, revision: 100 }]);
  expect(useTransfersStore.getState().transfers[0]).toMatchObject({
    status: "error",
    stopping: false,
    error,
  });
});

test("暂停中、取消中和结束态不显示速度或剩余时间", () => {
  const item = {
    ...useTransfersStore.getState().transfers[0],
    transferred: 1,
    total: 1000,
    speed: 2,
  };
  for (const patch of [
    { paused: true },
    { controlPending: true },
    { cancelling: true },
    { stopping: true },
    { status: "success" as const },
  ]) {
    expect(transferMetrics({ ...item, ...patch })).toMatchObject({
      speed: null,
      eta: null,
    });
  }
  expect(transferMetrics(item).eta).not.toBeNull();
});
