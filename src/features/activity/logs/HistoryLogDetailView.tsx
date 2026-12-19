import { Trans, useLingui } from "@lingui/react/macro";
import { Clock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { CollapsibleMotion } from "~/components/motion";
import { Spinner } from "~/components/ui/spinner";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { ActivityLog } from "~/types";

import { logAction, logObject } from "./log-labels";
import { logSource } from "./log-source";
import { logDetail } from "./log-utils";
import { LogDetailShell } from "./LogDetailShell";
import { LogResult } from "./LogResult";
import type { ActivityLogsController } from "./use-activity-logs";
import type { ExecutionLogs } from "./use-execution-logs";

export default function HistoryLogDetailView({
  log,
  controller,
  execution,
  onBack,
}: {
  log: ActivityLog;
  controller: ActivityLogsController;
  execution: ExecutionLogs;
  onBack: (event?: { detail: number }) => void;
}) {
  const { t, i18n } = useLingui();
  const desktop = useDesktopLayout();
  const dateFormat = new Intl.DateTimeFormat(i18n.locales ?? i18n.locale, {
    dateStyle: "short",
    timeStyle: "medium",
  });
  const [metadata, setMetadata] = useState(false);
  const detail = logDetail(log, t);

  return (
    <LogDetailShell
      focusKey={log.id}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{logAction(log, t)}</span>
          <LogResult log={log} labels={controller.resultLabels} />
        </span>
      }
      description={logObject(log, t)}
      metadataOpen={metadata}
      onMetadataOpenChange={setMetadata}
      onBack={onBack}
      contextMeta={
        <>
          <span className="bg-muted/80 text-foreground rounded px-1.5 py-0.5 font-medium">
            {controller.sourceLabels[log.source] ?? logSource(log.source, t)}
          </span>
          <time
            className="text-muted-foreground inline-flex items-center gap-1 tabular-nums"
            dateTime={new Date(log.createdAt).toISOString()}
          >
            <Clock aria-hidden className="size-3" />
            {dateFormat.format(new Date(log.createdAt))}
          </time>
        </>
      }
      contextAction={
        detail ? (
          <CopyButton
            variant="soft"
            size={desktop ? "xs" : "icon-xs"}
            value={detail}
            showLabel={desktop}
            label={t`复制摘要`}
            onError={(error) => toast.error(describeError(error, t))}
          />
        ) : null
      }
    >
      <section className="border-border/80 bg-card/70 overflow-hidden rounded-xl border">
        <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
          <h2 className="text-muted-foreground text-xs font-medium">
            <Trans comment="日志详情中已持久保存的业务信息或错误">
              历史摘要
            </Trans>
          </h2>
        </div>
        <div className="flex flex-col gap-2.5 px-3.5 py-3">
          {detail ? (
            <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-wrap select-text">
              {detail}
            </p>
          ) : null}
          {log.operationId ? (
            execution.loading ? (
              <p
                role="status"
                className="text-muted-foreground inline-flex items-center gap-2 text-xs"
              >
                <Spinner className="size-3.5" />
                <Trans>正在读取执行详情…</Trans>
              </p>
            ) : execution.error ? (
              <InlineErrorBanner>
                <Trans>读取执行详情失败</Trans> ·{" "}
                {describeError(execution.error, t)}
              </InlineErrorBanner>
            ) : (
              <p className="app-description">
                <Trans>当前未保留执行详情，历史摘要仍可查看。</Trans>
              </p>
            )
          ) : !detail ? (
            <p className="app-description">
              <Trans>此操作仅保留摘要。</Trans>
            </p>
          ) : null}
        </div>
      </section>

      <CollapsibleMotion open={metadata}>
        <section className="border-border/80 bg-card/70 overflow-hidden rounded-xl border">
          <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
            <h2 className="text-muted-foreground text-xs font-medium">
              <Trans>元信息</Trans>
            </h2>
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 px-3.5 py-3 text-xs">
            <dt className="text-muted-foreground">
              <Trans comment="历史摘要元信息中的原始操作代码">操作标识</Trans>
            </dt>
            <dd className="font-mono break-all select-text">
              {log.requestType}
            </dd>
            <dt className="text-muted-foreground">
              <Trans comment="历史摘要元信息中未经展示格式化的操作对象">
                对象原值
              </Trans>
            </dt>
            <dd className="font-mono break-all select-text">{log.ip || "—"}</dd>
            {log.operationId ? (
              <>
                <dt className="text-muted-foreground">
                  <Trans comment="历史摘要关联的内存执行记录标识">
                    执行记录 ID
                  </Trans>
                </dt>
                <dd className="font-mono break-all select-text">
                  {log.operationId}
                </dd>
              </>
            ) : null}
          </dl>
        </section>
      </CollapsibleMotion>
    </LogDetailShell>
  );
}
