import { useActivityExecutionLogs } from "./ActivityProvider";
import ExecutionLogList from "./logs/ExecutionLogList";
import type { ActivityLogsController } from "./logs/use-activity-logs";

/** 活动中心的实时执行日志页签；视图开关不影响应用级日志会话。 */
export default function ExecutionLogActivity({
  history,
}: {
  history: ActivityLogsController;
}) {
  const logs = useActivityExecutionLogs();
  return (
    <div
      data-activity-log-list=""
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <ExecutionLogList logs={logs} history={history} />
    </div>
  );
}
