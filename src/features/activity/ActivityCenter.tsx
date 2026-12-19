import { Trans, useLingui } from "@lingui/react/macro";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { UpdaterActivity } from "~/features/updater/integration";
import { useTransfersStore } from "~/store/transfers";

import {
  type ActivityTab,
  type LogFilter,
  useActivityViewStore,
} from "./activity-view-store";
import { useActivityExecutionLogs } from "./ActivityProvider";
import ExecutionLogActivity from "./ExecutionLogActivity";
import ExecutionLogToolbar from "./logs/ExecutionLogToolbar";
import { logSource } from "./logs/log-source";
import LogFilters from "./logs/LogFilters";
import type { ActivityLogsController } from "./logs/use-activity-logs";
import PoetrySyncActivity from "./transfers/PoetrySyncActivity";
import TransferActivity from "./transfers/TransferActivity";
import TransferActivityToolbar from "./transfers/TransferActivityToolbar";

/**
 * 活动与日志主工作区：
 * 与待办、导入导出保持统一的顶部 40px 极细下划线页签带 + 紧凑轻描边筛选条语言。
 */
export function ActivityCenter({
  tab,
  onTabChange,
  history,
}: {
  tab: ActivityTab;
  onTabChange: (tab: ActivityTab) => void;
  history: ActivityLogsController;
}) {
  const { t } = useLingui();
  const logs = useActivityExecutionLogs();
  const view = useActivityViewStore();
  const runningCount = useTransfersStore(
    (state) =>
      state.transfers.filter((item) => item.status === "running").length,
  );
  const sourceLabels = { ...history.sourceLabels };
  for (const operation of [...logs.operations, ...history.logs]) {
    if (!(operation.source in sourceLabels))
      sourceLabels[operation.source] = logSource(operation.source, t);
  }
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onTabChange(value as ActivityTab)}
      className="flex min-h-0 flex-1 flex-col gap-0"
    >
      <div
        data-activity-toolbar
        className="border-border/80 flex min-h-10 shrink-0 flex-wrap items-center gap-2 border-b px-3 max-md:min-h-12 md:gap-4 md:px-4"
      >
        <TabsList variant="line" className="h-10 shrink-0 self-stretch">
          <TabsTrigger value="tasks" className="gap-1.5 text-xs">
            <Trans>任务</Trans>
            {runningCount > 0 ? (
              <span className="text-muted-foreground tabular-nums">
                {runningCount}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="logs" className="text-xs">
            <Trans comment="活动中心页签，统一展示历史操作摘要与当前执行详情">
              日志
            </Trans>
          </TabsTrigger>
        </TabsList>
        {tab === "tasks" ? (
          <TransferActivityToolbar />
        ) : (
          <ExecutionLogToolbar logs={logs} />
        )}
      </div>

      <TabsContent
        value="tasks"
        className="group/activity-tasks flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto md:overflow-hidden [&>section]:mx-3 [&>section]:shrink-0 [&>section]:first:mt-3 md:[&>section]:mx-4 md:[&>section]:first:mt-4"
      >
        <UpdaterActivity />
        <PoetrySyncActivity />
        <TransferActivity />
      </TabsContent>

      <TabsContent
        value="logs"
        className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden"
      >
        <LogFilters
          controller={{
            sourceLabels,
            resultLabels: {
              ...history.resultLabels,
              canceled: t({
                comment: "统一日志结果筛选，包含主动取消和执行中断",
                message: "已取消 / 中断",
              }),
              running: t`执行中`,
              unverified: t`未验证`,
            },
            query: view.query,
            setQuery: view.setLogQuery,
            source: view.source,
            setSource: view.setLogSource,
            result: view.filter,
            setResult: (value) => view.setFilter(value as LogFilter),
            range: view.range,
            setRange: view.setLogRange,
            busy: false,
          }}
        />
        <div className="flex min-h-0 flex-1 flex-col">
          <ExecutionLogActivity history={history} />
        </div>
      </TabsContent>
    </Tabs>
  );
}
