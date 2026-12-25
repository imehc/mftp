import { i18n } from "@lingui/core";
import { afterEach, beforeEach, expect, it } from "vitest";

import { messages as enMessages } from "~/locales/en/messages";
import type { ActivityLog } from "~/types";

import { logAction, logObject } from "./log-labels";
import { logSource, logSourceLabels } from "./log-source";
import { filterUnifiedLogs, mergeLogs } from "./unified-logs";

const id = "12345678-abcd-4321-abcd-123456789abc";
const log: ActivityLog = {
  operationId: null,
  id: "log",
  createdAt: 0,
  source: "hosts",
  requestType: "delete",
  ip: id,
  result: "success",
};

beforeEach(() => {
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
});

afterEach(() => {
  i18n.activate("zh-CN");
});

it("相同操作代码按来源显示不同含义", () => {
  expect(logAction(log)).toBe("删除主机");
  expect(logAction({ ...log, source: "todo" })).toBe("删除待办");
  expect(logAction({ ...log, source: "sftp" })).toBe("删除文件");
});

it("缺少名称的对象显示类型与短标识且保留原始日志", () => {
  expect(logObject(log)).toBe("主机 · 12345678…");
  expect(log.ip).toBe(id);
  expect(logObject({ ...log, source: "data", ip: "" })).toBe("应用数据");
});

it("名称、路径与网络地址不会按标识截断", () => {
  expect(
    logObject({
      ...log,
      source: "ssh",
      requestType: "connect",
      ip: "192.168.1.10",
      detail: "开发服务器",
    }),
  ).toBe("开发服务器 · 192.168.1.10");
  const path = "/home/user/archive/1234567890abcdef.txt";
  expect(logObject({ ...log, source: "sftp", detail: path })).toBe(path);
  expect(
    logObject({
      ...log,
      source: "lan",
      requestType: "download",
      ip: "192.168.1.10",
    }),
  ).toBe("访问设备 · 192.168.1.10");
});

it("旧版错误诊断不会冒充文件或主机名称", () => {
  const failed: ActivityLog = {
    ...log,
    source: "sftp",
    result: "failed",
    detail: "Connection lost",
    error: {
      kind: "external",
      code: "legacy:raw",
      message: "Connection lost",
      args: {},
    },
  };
  expect(logObject(failed)).toBe("SFTP 会话 · 12345678…");
  expect(logObject({ ...failed, error: null })).toBe("SFTP 会话 · 12345678…");
  expect(
    logObject({
      ...failed,
      detail: "/tmp/report.txt",
      error: { ...failed.error!, code: "io:operation" },
    }),
  ).toBe("/tmp/report.txt");
});

it("已知资源代码显示名称且未知值保留", () => {
  expect(logObject({ ...log, source: "poetry", ip: "annotations" })).toBe(
    "诗词注释库",
  );
  expect(
    logObject({
      ...log,
      source: "games",
      requestType: "create_room",
      ip: "gomoku/online-v2",
    }),
  ).toBe("五子棋房间");
  expect(logAction({ ...log, requestType: "future_action" })).toBe(
    "future_action",
  );
  expect(logAction({ ...log, source: "future" })).toBe("delete");
  expect(logObject({ ...log, source: "future" })).toBe(id);
  expect(logObject({ ...log, source: "future", ip: "" })).toBe("—");
});

it("搜索同时匹配可读操作、对象类型和完整原值", () => {
  const entries = mergeLogs([log], []);
  const search = (query: string) =>
    filterUnifiedLogs(
      entries,
      { query, source: "all", filter: "all", range: "all" },
      {},
    );
  expect(search("删除主机")).toHaveLength(1);
  expect(search("主机 · 12345678")).toHaveLength(1);
  expect(search(id)).toHaveLength(1);
  expect(search("delete")).toHaveLength(1);
});

it.each(["open", "hidden", "flip"])(
  "陆战棋 %s 的新协议房间仍显示可读名称",
  (variant) => {
    expect(
      logObject({
        ...log,
        source: "games",
        requestType: "create_room",
        ip: `junqi/${variant}/authority-v2/online-v2`,
      }),
    ).toBe("陆战棋房间");
  },
);

it("语言切换后操作、对象与搜索使用当前语言", () => {
  i18n.load("en", enMessages);
  i18n.activate("en");
  expect(logAction(log)).toBe("Delete Host");
  expect(logObject(log)).toBe("Host · 12345678…");
  expect(
    filterUnifiedLogs(
      mergeLogs([log], []),
      { query: "delete host", source: "all", filter: "all", range: "all" },
      {},
    ),
  ).toHaveLength(1);
  i18n.activate("zh-CN");
  expect(logAction(log)).toBe("删除主机");
  expect(logObject(log)).toBe("主机 · 12345678…");
});

it("新增模块来源、操作与对象说明完整覆盖", () => {
  const labels = logSourceLabels();
  expect(labels.music).toBe("音乐");
  expect(labels.mcp).toBe("MCP");
  expect(labels.updater).toBe("更新");
  expect(labels.agent_sessions).toBe("Agent 会话");
  expect(logSource("music")).toBe("音乐");
  expect(logSource("mcp")).toBe("MCP");
  expect(logSource("translation")).toBe("离线翻译");
  expect(logSource("agent_sessions")).toBe("Agent 会话");
  expect(logSource("runtime")).toBe("运行时");

  expect(logAction({ source: "music", requestType: "bilibili" })).toBe(
    "请求 Bilibili 接口",
  );
  expect(logAction({ source: "music", requestType: "cover_cache" })).toBe(
    "缓存媒体封面",
  );
  expect(logAction({ source: "mcp", requestType: "http" })).toBe(
    "处理 MCP 请求",
  );
  expect(logAction({ source: "mcp", requestType: "tools_list" })).toBe(
    "查看 MCP 工具目录",
  );
  expect(logAction({ source: "mcp", requestType: "tools_call" })).toBe(
    "调用 MCP 工具",
  );
  expect(logAction({ source: "mcp", requestType: "credential_rotate" })).toBe(
    "轮换 MCP 凭据",
  );
  expect(logAction({ source: "ssh", requestType: "trust_host_key" })).toBe(
    "信任主机指纹",
  );
  expect(logAction({ source: "sftp", requestType: "rsync_transfer" })).toBe(
    "执行 rsync 同步",
  );
  expect(logAction({ source: "ai", requestType: "testStreaming" })).toBe(
    "测试 AI 流式服务",
  );
  expect(
    logAction({ source: "updater", requestType: "android_download" }),
  ).toBe("下载 Android 更新包");
  expect(logAction({ source: "games", requestType: "create_party" })).toBe(
    "创建联机房间",
  );
  expect(logAction({ source: "poetry", requestType: "github_archive" })).toBe(
    "下载诗词库归档",
  );
  expect(logAction({ source: "lan", requestType: "upload_check" })).toBe(
    "检查上传状态",
  );
  expect(logAction({ source: "runtime", requestType: "selection-qa" })).toBe(
    "划词诊断追踪",
  );
  expect(
    logAction({ source: "agent_sessions", requestType: "session.archive" }),
  ).toBe("归档会话");
  expect(
    logAction({ source: "agent_sessions", requestType: "session.unarchive" }),
  ).toBe("取消归档");
  expect(
    logAction({ source: "agent_sessions", requestType: "session.delete" }),
  ).toBe("删除会话");

  expect(
    logObject({
      ...log,
      source: "games",
      requestType: "create_party",
      ip: "billiards",
    }),
  ).toBe("台球房间");
  expect(
    logObject({
      ...log,
      source: "sftp",
      requestType: "rsync_transfer",
      detail: "/local ⇄ /remote",
    }),
  ).toBe("/local ⇄ /remote");
  expect(
    logObject({
      ...log,
      source: "mcp",
      requestType: "credential_revoke",
      ip: id,
    }),
  ).toBe("MCP 凭据 · 12345678…");
  expect(
    logObject({
      ...log,
      source: "agent_sessions",
      requestType: "session.delete",
      ip: "codex:019a20cb",
    }),
  ).toBe("Agent 会话 · codex:019a20cb");
  expect(
    logObject({
      ...log,
      source: "music",
      requestType: "lyrics_search",
      ip: "lrclib.net",
    }),
  ).toBe("歌词 · lrclib.net");
});
