import { Plural, Trans, useLingui } from "@lingui/react/macro";
import {
  ArrowLeft,
  Check,
  Copy,
  Info,
  Lock,
  MessagesSquare,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { AgentSessionSummary } from "~/bindings";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import { customErrorMessages } from "~/lib/errors/messages";

import { AgentIcon, agentName } from "./agents";
import { SessionConversation } from "./SessionConversation";
import { useSessionDetail } from "./use-session-detail";

function CopyableMetaRow({ label, value }: { label: string; value: string }) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copy() {
    try {
      await copyPlainText(value);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <div className="flex flex-col gap-0.5 py-1.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-[11px]">{label}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t`复制`}
          title={t`复制`}
          className="size-5 shrink-0"
          onClick={() => void copy()}
        >
          {copied ? (
            <Check className="text-success size-3" />
          ) : (
            <Copy className="size-3" />
          )}
        </Button>
      </div>
      <p className="text-foreground font-mono text-[11px] [overflow-wrap:anywhere]">
        {value}
      </p>
    </div>
  );
}

export function SessionDetail({
  session,
  generation,
  search,
  onlyChat,
  expanded,
  partialNotified = false,
  onOnlyChatChange,
  onClose,
}: {
  session: AgentSessionSummary;
  generation: string;
  search: string;
  onlyChat: boolean;
  expanded: boolean;
  partialNotified?: boolean;
  onOnlyChatChange: (value: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const c = useSessionDetail(session, generation);
  const [copiedId, setCopiedId] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copySessionId() {
    if (!session.sessionId) return;
    try {
      await copyPlainText(session.sessionId);
      setCopiedId(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiedId(false), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  const partial = c.result?.complete === false && !partialNotified;
  const encrypted = session.contentAvailability === "encrypted";
  const readableMatch =
    !!search.trim() &&
    c.result?.messages.find((message) => message.index === session.matchIndex);
  const matchedOutsideChat =
    readableMatch &&
    readableMatch.role !== "user" &&
    readableMatch.role !== "assistant";
  const messages =
    c.result?.messages.filter(
      (message) =>
        !onlyChat ||
        message.role === "user" ||
        message.role === "assistant" ||
        (!!search.trim() && message.index === session.matchIndex),
    ) ?? [];

  return (
    <section className="agent-detail bg-background flex min-h-0 min-w-0 flex-col">
      {/* 紧凑 2 行专业顶栏：省出阅读高度，保留 session ID 一键复制与元信息抽屉。 */}
      <div className="border-border/80 flex shrink-0 flex-col gap-1.5 border-b px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="@[44rem]/session:hidden"
            aria-label={t`返回会话列表`}
            onClick={onClose}
          >
            <ArrowLeft />
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
            {session.title || <Trans>无标题会话</Trans>}
          </h2>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t`会话信息`}
                title={t`会话信息`}
              >
                <Info />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="ui-density-adaptive max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
            >
              <div className="divide-border/70 flex flex-col divide-y text-xs">
                <div className="flex items-center gap-2 pb-2">
                  <AgentIcon agent={session.agent} />
                  <span className="font-medium">
                    {agentName(session.agent)}
                  </span>
                </div>
                {session.model ? (
                  <CopyableMetaRow label={t`模型`} value={session.model} />
                ) : null}
                {session.sessionId ? (
                  <CopyableMetaRow
                    label="session ID"
                    value={session.sessionId}
                  />
                ) : null}
                {session.cwd ? (
                  <CopyableMetaRow label={t`位置`} value={session.cwd} />
                ) : null}
                <CopyableMetaRow label={t`完整路径`} value={session.path} />
                {encrypted && c.result && c.result.total > 0 ? (
                  <p className="app-description pt-2">
                    <Trans>用户和助手正文已加密，仅能读取工具与记忆。</Trans>
                  </p>
                ) : null}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <AgentIcon agent={session.agent} />
            <span className="text-foreground/90 font-medium">
              {agentName(session.agent)}
            </span>
          </span>
          {session.model ? (
            <span
              className="bg-muted text-muted-foreground max-w-44 min-w-0 shrink truncate rounded px-1.5 py-0.25 font-mono text-[11px]"
              title={session.model}
            >
              {session.model}
            </span>
          ) : null}
          {session.archived ? (
            <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.25 text-[11px]">
              <Trans>已归档</Trans>
            </span>
          ) : null}
          {session.sessionId ? (
            <button
              type="button"
              onClick={() => void copySessionId()}
              title={t`复制 session ID`}
              aria-label={t`复制 session ID`}
              className="text-muted-foreground hover:bg-accent hover:text-foreground inline-flex max-w-44 min-w-0 cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors"
            >
              <span className="min-w-0 truncate">{session.sessionId}</span>
              {copiedId ? (
                <Check className="text-success size-3 shrink-0" />
              ) : (
                <Copy className="size-3 shrink-0 opacity-70" />
              )}
            </button>
          ) : (
            <span className="text-muted-foreground/75 text-[11px]">
              <Trans>来源未记录 session ID</Trans>
            </span>
          )}
          <span className="text-muted-foreground ml-auto shrink-0 font-mono text-[11px] tabular-nums">
            <Plural
              value={session.messageCount}
              one="# 条对话"
              other="# 条对话"
            />
          </span>
        </div>
      </div>

      {c.error ? (
        <div className="border-border/70 shrink-0 border-b px-3.5 py-2">
          <InlineErrorBanner
            action={
              <Button variant="outline" size="xs" onClick={c.retry}>
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(c.error, t)}
          </InlineErrorBanner>
        </div>
      ) : partial ? (
        <div
          role="alert"
          className="border-warning/30 bg-warning/8 flex shrink-0 items-center gap-2 border-b px-3.5 py-2 text-xs"
        >
          <TriangleAlert
            aria-hidden
            className="text-warning size-3.5 shrink-0"
          />
          <span className="text-foreground/90">
            {t(customErrorMessages["agent_sessions:partial"])}
          </span>
        </div>
      ) : null}

      {c.busy ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <StateView kind="loading" title={<Trans>正在读取对话</Trans>} />
        </div>
      ) : (
        c.result &&
        (encrypted && (onlyChat || !c.result.total) && !readableMatch ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <StateView
              kind="empty"
              icon={<Lock className="size-4" />}
              title={<Trans>对话正文已加密</Trans>}
              description={<Trans>此来源的用户与助手正文无法读取。</Trans>}
              action={
                c.result.total > 0 ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => onOnlyChatChange(false)}
                  >
                    <Trans comment="关闭只看对话，展示此加密会话中可读的工具和记忆">
                      查看可读记录
                    </Trans>
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {onlyChat && matchedOutsideChat ? (
              <p className="app-description border-border/60 bg-muted/30 shrink-0 border-b px-3.5 py-1.5">
                <Trans>已显示命中的工具、思考或系统记录。</Trans>
              </p>
            ) : null}
            {c.result.total === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <StateView
                  kind="empty"
                  icon={<MessagesSquare className="size-4" />}
                  title={<Trans>暂无可读记录</Trans>}
                />
              </div>
            ) : (
              <SessionConversation
                agent={session.agent}
                messages={messages}
                matchIndex={session.matchIndex}
                search={search}
                generation={generation}
                sessionKey={session.key}
                expanded={expanded}
                hasMore={c.result.nextOffset !== null && !c.error}
                loadCursor={c.result.nextOffset ?? 0}
                loadingMore={c.loadingMore}
                onLoadMore={c.loadMore}
              />
            )}
            <div className="border-border/70 bg-canvas/35 flex h-9 shrink-0 items-center justify-between gap-2 border-t px-3">
              {c.firstOffset > 0 ? (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={c.loadingMore}
                  onClick={() => void c.loadEarlier()}
                >
                  <Trans>较早记录</Trans>
                </Button>
              ) : (
                <span />
              )}
              <span
                className="app-description font-mono text-[11px] tabular-nums"
                role="status"
              >
                {c.loadingMore ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <>
                    {c.result.messages.length === 0 ? 0 : c.firstOffset + 1}–
                    {c.firstOffset + c.result.messages.length} /{" "}
                    {c.result.total}
                  </>
                )}
              </span>
            </div>
          </>
        ))
      )}
    </section>
  );
}

export function SessionDetailEmpty() {
  return (
    <section className="bg-background hidden min-h-0 min-w-0 items-center justify-center p-6 @[44rem]/session:flex">
      <StateView
        kind="empty"
        icon={<MessagesSquare className="size-4" />}
        title={<Trans>选择一个会话</Trans>}
        description={<Trans>在左侧列表选择任意会话以浏览对话记录</Trans>}
      />
    </section>
  );
}
