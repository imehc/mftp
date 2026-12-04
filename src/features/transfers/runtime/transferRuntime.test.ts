import { i18n } from "@lingui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TransferControlSnapshot } from "~/bindings";
import { TRANSFER_CONTROL, TRANSFER_PROGRESS } from "~/lib/events";
import { useTransfersStore } from "~/store/transfers";

const mocks = vi.hoisted(() => ({ listen: vi.fn(), states: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: mocks.listen }));
vi.mock("~/lib/ipc", () => ({ sftpTransferStates: mocks.states }));

import {
  installTransferRuntime,
  retryTransferRuntime,
} from "./transferRuntime";

let dispose: (() => void) | undefined;
const listeners = new Map<string, (event: { payload: unknown }) => void>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  listeners.clear();
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  useTransfersStore.setState({ transfers: [], runtimeError: undefined });
  mocks.states.mockResolvedValue([]);
  mocks.listen.mockImplementation(async (name, callback) => {
    listeners.set(name, callback);
    return vi.fn();
  });
});

afterEach(() => {
  dispose?.();
  vi.useRealTimers();
});

describe("传输运行期", () => {
  it("任一订阅失败都会退避重连，手动重试重置退避", async () => {
    mocks.listen.mockRejectedValue(new Error("offline"));
    dispose = installTransferRuntime();
    await vi.advanceTimersByTimeAsync(999);
    expect(mocks.listen).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.listen).toHaveBeenCalledTimes(4);
    mocks.listen.mockResolvedValue(vi.fn());
    retryTransferRuntime();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.listen).toHaveBeenCalledTimes(6);
    expect(useTransfersStore.getState().runtimeError).toBeUndefined();
    await vi.advanceTimersByTimeAsync(30000);
    expect(mocks.listen).toHaveBeenCalledTimes(6);
  });

  it("无任务时不轮询，丢失控制事件后补读后端状态", async () => {
    dispose = installTransferRuntime();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.states).not.toHaveBeenCalled();
    useTransfersStore.getState().start("task", "上传");
    mocks.states.mockResolvedValue([
      {
        id: "task",
        revision: 3,
        paused: true,
        pausable: true,
        cancelling: false,
        error: null,
      },
    ]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.states).toHaveBeenCalledWith(["task"]);
    expect(useTransfersStore.getState().transfers[0].paused).toBe(true);
  });

  it("控制事件先刷新已缓存进度，迟到进度不能覆盖取消状态", async () => {
    useTransfersStore.getState().start("task", "上传");
    dispose = installTransferRuntime();
    await vi.advanceTimersByTimeAsync(0);
    listeners.get(TRANSFER_PROGRESS)!({
      payload: { id: "task", phase: "上传中", transferred: 100, total: 200 },
    });
    const control: TransferControlSnapshot = {
      id: "task",
      revision: 1,
      paused: false,
      pausable: true,
      cancelling: true,
      error: null,
    };
    listeners.get(TRANSFER_CONTROL)!({ payload: control });
    listeners.get(TRANSFER_PROGRESS)!({
      payload: { id: "task", phase: "上传中", transferred: 150, total: 200 },
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(useTransfersStore.getState().transfers[0]).toMatchObject({
      phase: "正在取消",
      cancelling: true,
      transferred: 150,
      speed: null,
    });
  });

  it("被替换订阅的迟到失败不影响新运行期，释放后不再补读", async () => {
    let reject!: (error: Error) => void;
    mocks.listen.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    dispose = installTransferRuntime();
    retryTransferRuntime();
    reject(new Error("stale"));
    await vi.advanceTimersByTimeAsync(0);
    expect(useTransfersStore.getState().runtimeError).toBeUndefined();
    dispose();
    useTransfersStore.getState().start("task", "上传");
    await vi.advanceTimersByTimeAsync(30000);
    expect(mocks.states).not.toHaveBeenCalled();
  });
});
