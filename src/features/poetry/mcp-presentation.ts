import { msg } from "@lingui/core/macro";

export const poetryMcpPresentation = {
  title: msg({
    message: "古诗词",
    comment: "MCP 工具目录和授权矩阵中的模块名称",
  }),
  tools: {
    poetry_search: msg`搜索诗词`,
    poetry_get: msg`读取诗词原文`,
  },
};
