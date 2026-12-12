import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowLeft, Clock, Ellipsis } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Spinner } from "~/components/ui/spinner";
import type { ExecutionLogs } from "~/features/connection-diagnostics/use-execution-logs";
import { describeError } from "~/lib/errors";
import type { ActivityLog } from "~/types";

import { logAction, logObject } from "./log-labels";
import { logDetail } from "./log-utils";
import { LogResult } from "./LogResult";
import type { ActivityLogsController } from "./use-activity-logs";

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
  const dateFormat = new Intl.DateTimeFormat(i18n.locales ?? i18n.locale, {
    dateStyle: "short",
    timeStyle: "medium",
  });
  const scroll = useRef<HTMLDivElement>(null);
  const [metadata, setMetadata] = useState(false);

  useLayoutEffect(() => {
    scroll.current?.focus();
  }, [log.id]);

  const detail = logDetail(log, t);

  return (
    <>
      <ToolPageHeader
        showHome={false}
        showActivity={false}
        title={
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate">{logAction(log, t)}</span>
            <LogResult log={log} labels={controller.resultLabels} />
          </span>
        }
        description={logObject(log, t)}
        leading={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`返回日志列表`}
            onClick={onBack}
          >
            <ArrowLeft />
          </Button>
        }
        trailing={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t`日志详情操作`}
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="ui-density-adaptive">
              <DropdownMenuGroup>
                <DropdownMenuCheckboxItem
                  checked={metadata}
                  onCheckedChange={setMetadata}
                >
                  <Trans>元信息</Trans>
                </DropdownMenuCheckboxItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <div
        data-log-context
        className="border-border/70 bg-canvas/45 shrink-0 border-b px-3 py-2 md:px-4"
      >
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="bg-muted/80 text-foreground rounded px-1.5 py-0.5 font-medium">
              {controller.sourceLabels[log.source] ?? log.source}
            </span>
            <time
              className="text-muted-foreground inline-flex items-center gap-1 tabular-nums"
              dateTime={new Date(log.createdAt).toISOString()}
            >
              <Clock aria-hidden className="size-3" />
              {dateFormat.format(new Date(log.createdAt))}
            </time>
          </div>
          {detail ? (
            <CopyButton
              variant="soft"
              size="xs"
              value={detail}
              showLabel
              label={t`复制摘要`}
              onError={(error) => toast.error(describeError(error, t))}
            />
          ) : null}
        </div>
      </div>

      <div
        ref={scroll}
        role="region"
        aria-label={t`日志详情`}
        tabIndex={0}
        className="app-scroll-safe-end min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 outline-none md:px-4"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onBack();
          }
        }}
      >
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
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
                  <Alert variant="destructive">
                    <AlertDescription>
                      <Trans>读取执行详情失败</Trans> ·{" "}
                      {describeError(execution.error, t)}
                    </AlertDescription>
                  </Alert>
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

          {metadata ? (
            <section className="border-border/80 bg-card/70 overflow-hidden rounded-xl border">
              <div className="border-border/70 bg-muted/35 border-b px-3.5 py-2">
                <h2 className="text-muted-foreground text-xs font-medium">
                  <Trans>元信息</Trans>
                </h2>
              </div>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 px-3.5 py-3 text-xs">
                <dt className="text-muted-foreground">
                  <Trans comment="历史摘要元信息中的原始操作代码">
                    操作标识
                  </Trans>
                </dt>
                <dd className="font-mono break-all select-text">
                  {log.requestType}
                </dd>
                <dt className="text-muted-foreground">
                  <Trans comment="历史摘要元信息中未经展示格式化的操作对象">
                    对象原值
                  </Trans>
                </dt>
                <dd className="font-mono break-all select-text">
                  {log.ip || "—"}
                </dd>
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
          ) : null}
        </div>
      </div>
    </>
  );
}
