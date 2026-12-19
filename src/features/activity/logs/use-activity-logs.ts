import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";

import type { ActivityLog } from "~/types";

import { logSourceLabels } from "./log-source";
import { logPageQuery } from "./queries";

export function useActivityLogs({
  enabled = true,
}: { enabled?: boolean } = {}) {
  const { t } = useLingui();
  const page = useQuery({ ...logPageQuery(), enabled });
  const logs =
    page.data?.entries
      .map((entry) => entry.summary)
      .filter((entry): entry is ActivityLog => entry !== null) ?? [];
  const loading = page.isLoading;
  const error = page.error?.payload ?? page.data?.health.error ?? null;
  const sourceLabels = logSourceLabels(t);
  const resultLabels: Record<string, string> = {
    success: t`成功`,
    failed: t`失败`,
    canceled: t`已取消`,
    denied: t({
      comment: "活动日志结果：请求因未授权或权限不足被拒绝",
      message: "已拒绝",
    }),
    blocked: t({
      comment: "活动日志结果：请求因尝试次数过多被拦截",
      message: "已拦截",
    }),
    pending: t({
      comment: "活动日志结果：访问申请等待确认",
      message: "待处理",
    }),
    observed: t({
      comment: "运行时诊断事件已记录",
      message: "已记录",
    }),
  };

  async function reload() {
    await page.refetch({ cancelRefetch: false });
  }

  return {
    logs,
    loading,
    error,
    reload,
    sourceLabels,
    resultLabels,
  };
}

export type ActivityLogsController = ReturnType<typeof useActivityLogs>;
