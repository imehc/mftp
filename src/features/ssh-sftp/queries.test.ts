import { afterEach, expect, it, vi } from "vitest";

import { ipcQuery, queryClient } from "~/lib/query-client";

import {
  directoryQuery,
  fileInfoQuery,
  forgetSessionQueries,
  isSessionDirectoryQuery,
  runSftpWrite,
} from "./queries";

afterEach(() => queryClient.clear());

it("写入部分失败仍使源目标目录和属性过期，保留其他会话", async () => {
  const keys = [
    directoryQuery("a", "/source/").queryKey,
    directoryQuery("a", "/target").queryKey,
    fileInfoQuery("a", "/source/file").queryKey,
  ];
  keys.forEach((key) => queryClient.setQueryData(key, []));
  const other = directoryQuery("b", "/source").queryKey;
  queryClient.setQueryData(other, []);
  const error = new Error("Partial write");
  await expect(
    runSftpWrite("a", async () => {
      throw error;
    }),
  ).rejects.toBe(error);
  for (const key of keys)
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
});

it("awaitRefresh 会先回调 onAfterWrite 并等待可见目录补读完成", async () => {
  const key = directoryQuery("a", "/home").queryKey;
  queryClient.setQueryData(key, []);
  let finishRead!: (value: number[]) => void;
  const order: string[] = [];
  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      event.action.type === "invalidate" &&
      isSessionDirectoryQuery(event.query, "a", "/home/")
    ) {
      order.push("invalidate");
      void queryClient.query(
        ipcQuery(
          key,
          () =>
            new Promise<number[]>((resolve) => {
              finishRead = resolve;
            }),
        ),
      );
    }
  });
  try {
    let settled = false;
    const task = runSftpWrite("a", async () => {}, {
      onAfterWrite: () => order.push("afterWrite"),
      awaitRefresh: true,
    }).then(() => {
      settled = true;
      order.push("done");
    });

    await vi.waitFor(() => {
      expect(finishRead).toBeTypeOf("function");
    });
    expect(order).toEqual(["afterWrite", "invalidate"]);
    expect(settled).toBe(false);

    finishRead([1]);
    await task;
    expect(settled).toBe(true);
    expect(order).toEqual(["afterWrite", "invalidate", "done"]);
  } finally {
    unsubscribe();
  }
});

it("会话关闭后迟到的目录读取不恢复缓存", async () => {
  let finish!: (data: number[]) => void;
  const reading = queryClient
    .query(
      ipcQuery(
        ["ssh", "a", "directory", "/"],
        () =>
          new Promise<number[]>((resolve) => {
            finish = resolve;
          }),
      ),
    )
    .catch(() => undefined);
  forgetSessionQueries("a");
  finish([1]);
  await reading;
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
});
