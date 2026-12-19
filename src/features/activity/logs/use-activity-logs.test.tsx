// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import { createAppQueryClient } from "~/lib/query-client";
import { messages as zhMessages } from "~/locales/zh-CN/messages";
import type { ActivityLog } from "~/types";

import { logPage } from "./__fixtures__/page";
import { clearLogQueries } from "./queries";

const port = vi.hoisted(() => ({
  read: vi.fn(),
  diagnosticsClear: vi.fn(),
}));

vi.mock("~/lib/ipc", () => ({
  logsPage: port.read,
  diagnosticsClear: port.diagnosticsClear,
}));

import { useActivityLogs } from "./use-activity-logs";

const row: ActivityLog = {
  id: "history-1",
  operationId: "runtime-1",
  createdAt: 1000,
  source: "sftp",
  requestType: "upload",
  ip: "/workspace/file.txt",
  result: "success",
  detail: null,
  error: null,
};
const other = { ...row, id: "history-2", operationId: "runtime-2" };
const failure = {
  kind: "external",
  code: "storage:test",
  message: "Storage unavailable",
  args: {},
};
let client: ReturnType<typeof createAppQueryClient>;
let root: Root;
let container: HTMLDivElement;
let controller: ReturnType<typeof useActivityLogs>;

function Probe() {
  const logs = useActivityLogs();
  useEffect(() => {
    controller = logs;
  }, [logs]);
  return null;
}

beforeEach(async () => {
  vi.clearAllMocks();
  client = createAppQueryClient();
  port.read.mockResolvedValue(logPage([], [row, other]));
  port.diagnosticsClear.mockResolvedValue(undefined);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.load("zh-CN", zhMessages);
  i18n.activate("zh-CN");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryProvider client={client}>
        <I18nProvider i18n={i18n}>
          <Probe />
        </I18nProvider>
      </QueryProvider>,
    ),
  );
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  client.clear();
  vi.unstubAllGlobals();
});

describe("统一日志摘要查询边界", () => {
  it("清空统一日志后按文件重读，释放历史与内存投影", async () => {
    port.read.mockResolvedValue(logPage());
    await act(async () => clearLogQueries(client));
    expect(port.diagnosticsClear).toHaveBeenCalledOnce();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(controller.logs).toEqual([]);
  });

  it("重读失败保留原摘要与结构化错误，不伪装成空历史", async () => {
    port.read.mockRejectedValueOnce(failure);
    await act(async () => controller.reload());
    expect(controller.logs).toEqual([row, other]);
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(controller.error).toEqual(failure);
    expect(controller.loading).toBe(false);
  });
});
