// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import { runSftpWrite } from "~/features/ssh-sftp/queries";
import { startSftpTransfer } from "~/features/ssh-sftp/transfer-task";
import { queryClient } from "~/lib/query-client";
import { useTransfersStore } from "~/store/transfers";
import type { Session, SftpEntry } from "~/types";

import { useSftpNavigation } from "./useSftpNavigation";

const ipcMock = vi.hoisted(() => ({
  sftpStartDir: vi.fn(),
  sftpHome: vi.fn(),
  sftpList: vi.fn(),
  sftpUpload: vi.fn(),
  sftpRename: vi.fn(),
}));

vi.mock("~/lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/ipc")>();
  return {
    ...actual,
    sftpStartDir: ipcMock.sftpStartDir,
    sftpHome: ipcMock.sftpHome,
    sftpList: ipcMock.sftpList,
    sftpUpload: ipcMock.sftpUpload,
    sftpRename: ipcMock.sftpRename,
  };
});

type Navigation = ReturnType<typeof useSftpNavigation>;

function entry(name: string, parent = "/home"): SftpEntry {
  return {
    name,
    path: `${parent}/${name}`,
    isDir: false,
    isSymlink: false,
    size: 12,
    mtime: 1,
    mode: 0o644,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let nav: Navigation | undefined;
let root: Root;
let container: HTMLDivElement;

function Probe({
  session,
  visible,
  onReady,
}: {
  session: Session;
  visible: boolean;
  onReady: (value: Navigation) => void;
}) {
  const value = useSftpNavigation(session, visible);
  // 测试探针只能在提交后取得 hook 结果，渲染期间不写外部变量。
  useEffect(() => {
    onReady(value);
  }, [onReady, value]);
  return null;
}

function capture(value: Navigation) {
  nav = value;
}

function current(): Navigation {
  if (!nav) throw new Error("useSftpNavigation 尚未挂载");
  return nav;
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: "s1",
    hostId: "h1",
    title: "host",
    status: "connected",
    view: "sftp",
    ...overrides,
  };
}

async function flush() {
  for (let index = 0; index < 12; index += 1) await Promise.resolve();
}

async function renderNav(session: Session = makeSession(), visible = true) {
  await act(async () => {
    root.render(
      <QueryProvider>
        <Probe session={session} visible={visible} onReady={capture} />
      </QueryProvider>,
    );
    await flush();
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  queryClient.clear();
  useTransfersStore.setState({ transfers: [] });
  ipcMock.sftpStartDir.mockResolvedValue("/home");
  ipcMock.sftpHome.mockResolvedValue("/home");
  ipcMock.sftpList.mockResolvedValue([entry("old.txt")]);
  ipcMock.sftpUpload.mockResolvedValue(undefined);
  nav = undefined;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  queryClient.clear();
  vi.unstubAllGlobals();
});

describe("SFTP 目录导航与自动刷新", () => {
  it("文件连接断开后显式重试原目标目录", async () => {
    await renderNav();
    ipcMock.sftpList.mockRejectedValueOnce({
      kind: "external",
      code: "ssh:disconnected",
      message: "Unable to send FXP_OPENDIR",
      args: {},
    });
    await act(async () => {
      await current().load("/home/sub", "enter:/home/sub");
    });

    expect(current().cwd).toBe("/home");
    expect(current().loadError?.code).toBe("ssh:disconnected");
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(2);

    ipcMock.sftpList.mockResolvedValueOnce([entry("child.txt", "/home/sub")]);
    await act(async () => {
      await current().retryLoad();
    });

    expect(ipcMock.sftpList).toHaveBeenLastCalledWith("s1", "/home/sub");
    expect(current().cwd).toBe("/home/sub");
    expect(current().loadError).toBeNull();
  });

  it("上传成功后自动刷新当前可见目录，重试上传同样刷新", async () => {
    await renderNav();
    expect(current().cwd).toBe("/home");
    expect(current().entries.map((item) => item.name)).toEqual(["old.txt"]);
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);

    ipcMock.sftpList.mockResolvedValueOnce([
      entry("old.txt"),
      entry("uploaded.txt"),
    ]);
    await act(async () => {
      await startSftpTransfer({
        kind: "upload",
        sessionId: "s1",
        local: "/local/uploaded.txt",
        remote: "/home/uploaded.txt",
        label: "uploaded.txt",
      });
      await flush();
    });

    expect(ipcMock.sftpList).toHaveBeenCalledTimes(2);
    expect(current().entries.map((item) => item.name)).toEqual([
      "old.txt",
      "uploaded.txt",
    ]);

    // 失败后从传输坞重试，成功后依然能自动刷新目录。
    const failure = {
      kind: "external",
      code: "ssh:timed_out",
      message: "timeout",
      args: {},
    };
    ipcMock.sftpUpload
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(undefined);
    ipcMock.sftpList
      .mockResolvedValueOnce([entry("old.txt"), entry("uploaded.txt")])
      .mockResolvedValueOnce([
        entry("old.txt"),
        entry("uploaded.txt"),
        entry("retried.txt"),
      ]);

    await act(async () => {
      await startSftpTransfer({
        kind: "upload",
        sessionId: "s1",
        local: "/local/retried.txt",
        remote: "/home/retried.txt",
        label: "retried.txt",
      });
      await flush();
    });
    const failedTask = useTransfersStore.getState().transfers[0];
    expect(failedTask?.status).toBe("error");
    // 部分失败也会触发目录刷新，同步远端可能残留的中间状态。
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(3);

    await act(async () => {
      await failedTask!.retry!.run();
      await flush();
    });

    expect(ipcMock.sftpList).toHaveBeenCalledTimes(4);
    expect(current().entries.map((item) => item.name)).toEqual([
      "old.txt",
      "uploaded.txt",
      "retried.txt",
    ]);
  });

  it("面板隐藏时不发后台列表请求，切回文件视图时自动刷新", async () => {
    await renderNav(makeSession(), true);
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);

    // 切到终端视图（面板隐藏）。
    await renderNav(makeSession({ view: "terminal" }), false);
    await act(async () => {
      await runSftpWrite("s1", async () => {});
      await flush();
    });
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);

    // 切回文件视图时自动同步最新目录（覆盖终端修改与后台完成上传）。
    ipcMock.sftpList.mockResolvedValueOnce([
      entry("old.txt"),
      entry("from-terminal.txt"),
    ]);
    await renderNav(makeSession({ view: "sftp" }), true);
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(2);
    expect(current().entries.map((item) => item.name)).toEqual([
      "old.txt",
      "from-terminal.txt",
    ]);
  });

  it("断开会话在失效或切回视图时不再发起目录刷新", async () => {
    await renderNav(makeSession(), true);
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);

    await renderNav(makeSession({ status: "closed", view: "terminal" }), false);
    await renderNav(makeSession({ status: "closed", view: "sftp" }), true);
    await act(async () => {
      await runSftpWrite("s1", async () => {});
      await flush();
    });

    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);
  });

  it("切换目录途中遇到后台写操作取消查询时，不报错误并续读目标目录", async () => {
    await renderNav();
    expect(current().cwd).toBe("/home");

    const firstSub = deferred<SftpEntry[]>();
    ipcMock.sftpList
      .mockReturnValueOnce(firstSub.promise)
      .mockResolvedValueOnce([entry("child.txt", "/home/sub")]);

    let enterTask!: Promise<void>;
    await act(async () => {
      enterTask = current().load("/home/sub", "enter:/home/sub");
      await flush();
    });

    // 后台写操作触发 cancelQueries + invalidateQueries。
    await act(async () => {
      await runSftpWrite("s1", async () => {});
      firstSub.resolve([]);
      await enterTask;
      await flush();
    });

    expect(current().loadError).toBeNull();
    expect(current().cwd).toBe("/home/sub");
    expect(current().entries.map((item) => item.name)).toEqual(["child.txt"]);
  });

  it("其他会话的写操作不会刷新本会话目录", async () => {
    await renderNav();
    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);

    await act(async () => {
      await runSftpWrite("other-session", async () => {});
      await flush();
    });

    expect(ipcMock.sftpList).toHaveBeenCalledTimes(1);
  });
});
