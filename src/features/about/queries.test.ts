import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppDataUsage, AppDataUsageProgress } from "~/bindings";
import { createAppQueryClient } from "~/lib/query-client";

const mocks = vi.hoisted(() => ({
  appDataUsage: vi.fn(),
  listenAppDataUsage: vi.fn(),
}));

vi.mock("~/lib/ipc", () => ({
  appDataUsage: mocks.appDataUsage,
}));

vi.mock("~/lib/events", () => ({
  listenAppDataUsage: mocks.listenAppDataUsage,
}));

import { usageQuery } from "./queries";

const sampleUsage = {
  mainDatabaseBytes: 4096,
  totalBytes: 4096,
} satisfies Partial<AppDataUsage>;

describe("存储占用查询进度监听", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("先订阅后请求，合并高频进度并在完成后释放监听", async () => {
    const order: string[] = [];
    const unlisten = vi.fn();
    let emit!: (progress: AppDataUsageProgress) => void;
    let resolveUsage!: (value: typeof sampleUsage) => void;

    mocks.listenAppDataUsage.mockImplementation(
      async (
        _requestId: string,
        receive: (progress: AppDataUsageProgress) => void,
      ) => {
        order.push("listen");
        emit = receive;
        return unlisten;
      },
    );
    mocks.appDataUsage.mockImplementation(() => {
      order.push("ipc");
      return new Promise<typeof sampleUsage>((resolve) => {
        resolveUsage = resolve;
      });
    });

    const reported: (AppDataUsageProgress | null)[] = [];
    const client = createAppQueryClient();
    const pending = client.query(usageQuery((value) => reported.push(value)));

    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(["listen", "ipc"]);
    expect(mocks.listenAppDataUsage.mock.calls[0][0]).toBe(
      mocks.appDataUsage.mock.calls[0][0],
    );

    emit({ stage: "keys", scannedFiles: 12 });
    emit({ stage: "cache", scannedFiles: 30 });
    emit({ stage: "logs", scannedFiles: 45 });
    expect(reported).toEqual([{ stage: "keys", scannedFiles: 12 }]);

    await vi.advanceTimersByTimeAsync(160);
    expect(reported).toEqual([
      { stage: "keys", scannedFiles: 12 },
      { stage: "logs", scannedFiles: 45 },
    ]);

    resolveUsage(sampleUsage);
    const result = await pending;
    expect(result.totalBytes).toBe(4096);
    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(reported.at(-1)).toBeNull();

    emit({ stage: "database", scannedFiles: 99 });
    expect(reported.at(-1)).toBeNull();
  });

  it("监听失败时仍正常读取存储占用", async () => {
    mocks.listenAppDataUsage.mockRejectedValueOnce(new Error("no event"));
    mocks.appDataUsage.mockResolvedValueOnce(sampleUsage);

    const client = createAppQueryClient();
    const result = await client.query(usageQuery(() => {}));
    expect(result.mainDatabaseBytes).toBe(4096);
  });
});
