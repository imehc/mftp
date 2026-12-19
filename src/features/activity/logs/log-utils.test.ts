import { i18n } from "@lingui/core";
import { beforeEach, expect, it } from "vitest";

import type { ActivityLog } from "~/types";

import { hasLogDetail, logDetail } from "./log-utils";

const now = 10 * 24 * 60 * 60 * 1000;
const row: ActivityLog = {
  operationId: null,
  id: "a",
  createdAt: now,
  source: "sftp",
  requestType: "upload",
  ip: "README.md",
  result: "failed",
  detail: "transfer",
  error: {
    kind: "external",
    code: "io:operation",
    message: "Connection lost",
    args: {},
  },
};

beforeEach(() => {
  i18n.load("en", {});
  i18n.activate("en");
});

it("历史错误去重但不会隐藏缺少 detail 的错误", () => {
  const legacy = {
    ...row,
    detail: "Original error",
    error: {
      kind: "external" as const,
      code: "legacy:raw",
      message: "Original error",
      args: {},
    },
  };
  expect(logDetail(legacy)).toBe("Original error");
  expect(logDetail({ ...legacy, detail: null })).toBe("Original error");
});

it("历史摘要的内部标识和空白不构成详情，结构化错误仍可阅读", () => {
  expect(hasLogDetail({ ...row, detail: "  \n ", error: null })).toBe(false);
  expect(hasLogDetail({ ...row, detail: "actual output", error: null })).toBe(
    true,
  );
  expect(hasLogDetail({ ...row, detail: null })).toBe(true);
});
