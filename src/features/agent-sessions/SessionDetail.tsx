import { Plural, Trans, useLingui } from "@lingui/react/macro";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  Info,
  Lock,
  MessagesSquare,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { AgentSessionAction, AgentSessionSummary } from "~/bindings";
import { CopyButton, useCopyFeedback } from "~/components/CopyButton";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { describeError } from "~/lib/errors";
import { customErrorMessages } from "~/lib/errors/messages";
import { useSettingsStore } from "~/store/settings";

import { AgentIcon, agentName } from "./agents";
import { useAgentPaneScroll } from "./AgentSessionsMaterial";
import { SessionConversation } from "./SessionConversation";
import { useSessionDetail } from "./use-session-detail";

function CopyableMetaRow({ label, value }: { label: string; value: string }) {
  const { t } = useLingui();
  const liquid = useLiquidPageActive();

  return (
    <div className="flex flex-col gap-0.5 py-1.5 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-[11px]">{label}</span>
        <CopyButton
          variant={liquid ? "outline" : "ghost"}
          materialBackdrop={liquid ? "scene" : undefined}
          size="icon-xs"
          value={value}
          className={liquid ? "shrink-0" : "size-5 shrink-0 [&_svg]:size-3"}
          onError={(error) => toast.error(describeError(error, t))}
        />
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
  mutating = false,
  onMutate,
  onOnlyChatChange,
  onClose,
}: {
  session: AgentSessionSummary;
  generation: string;
  search: string;
  onlyChat: boolean;
  expanded: boolean;
  partialNotified?: boolean;
  mutating?: boolean;
  onMutate?: (
    session: AgentSessionSummary,
    action: AgentSessionAction,
  ) => Promise<void>;
  onOnlyChatChange: (value: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const c = useSessionDetail(session, generation, onlyChat);
  const { ref, topInset } = useAgentPaneScroll();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { copied: copiedId, copy: copyId } = useCopyFeedback({
    onError: (error) => toast.error(describeError(error, t)),
  });

  async function runAction(action: AgentSessionAction) {
    if (!onMutate || mutating) return;
    try {
      await onMutate(session, action);
      if (action === "delete") setDeleteOpen(false);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  const canArchive = !!onMutate && !!session.actions?.archive;
  const canUnarchive = !!onMutate && !!session.actions?.unarchive;
  const canDelete = !!onMutate && !!session.actions?.delete;
  const agentLabel = agentName(session.agent);
  const archiveLabel = t({
    message: "归档会话",
    comment: "通过官方 CLI 将当前会话归档",
  });
  const unarchiveLabel = t({
    message: "取消归档",
    comment: "通过官方 CLI 将已归档会话恢复为活跃状态",
  });
  const deleteLabel = t({
    message: "删除会话",
    comment: "通过官方 CLI 永久删除当前会话",
  });

  const partial = c.result?.complete === false && !partialNotified;
  const encrypted = session.contentAvailability === "encrypted";
  const readableMatch =
    !!search.trim() &&
    c.result?.messages.find((message) => message.index === session.matchIndex);
  const matchedOutsideChat =
    readableMatch &&
    readableMatch.role !== "user" &&
    readableMatch.role !== "assistant";
  const messages = c.result?.messages ?? [];

  return (
    <section
      ref={ref}
      data-agent-scroll-pane=""
      data-agent-detail=""
      className="agent-detail bg-background flex min-h-0 min-w-0 flex-col"
    >
      {/* 紧凑 2 行专业顶栏：省出阅读高度，保留 session ID 一键复制与元信息抽屉。 */}
      <div
        data-agent-pane-fixed=""
        className="border-border/80 flex shrink-0 flex-col gap-1.5 border-b px-3.5 py-2.5"
      >
        <div data-agent-detail-actions="" className="flex items-center gap-2">
          <Button
            variant={liquid ? "outline" : "ghost"}
            size={liquid ? "icon" : "icon-sm"}
            className="@[44rem]/session:hidden"
            aria-label={t`返回会话列表`}
            onClick={onClose}
          >
            <ArrowLeft />
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
            {session.title || <Trans>无标题会话</Trans>}
          </h2>
          {canArchive ? (
            <Button
              variant={liquid ? "outline" : "ghost"}
              size={liquid ? "icon" : "icon-sm"}
              aria-label={archiveLabel}
              title={archiveLabel}
              disabled={mutating}
              onClick={() => void runAction("archive")}
            >
              {mutating ? <Spinner className="size-3.5" /> : <Archive />}
            </Button>
          ) : null}
          {canUnarchive ? (
            <Button
              variant={liquid ? "outline" : "ghost"}
              size={liquid ? "icon" : "icon-sm"}
              aria-label={unarchiveLabel}
              title={unarchiveLabel}
              disabled={mutating}
              onClick={() => void runAction("unarchive")}
            >
              {mutating ? <Spinner className="size-3.5" /> : <ArchiveRestore />}
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              variant={liquid ? "outline" : "ghost"}
              size={liquid ? "icon" : "icon-sm"}
              className="hover:text-destructive"
              aria-label={deleteLabel}
              title={deleteLabel}
              disabled={mutating}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 />
            </Button>
          ) : null}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={liquid ? "outline" : "ghost"}
                size={liquid ? "icon" : "icon-sm"}
                aria-label={t`会话信息`}
                title={t`会话信息`}
              >
                <Info />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              data-agent-meta-popover=""
              align="end"
              className="max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
            >
              <div
                data-glass-list=""
                className="divide-border/70 flex flex-col divide-y text-xs"
              >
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
                {encrypted && c.result && c.result.unfilteredTotal > 0 ? (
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
              onClick={() => void copyId(session.sessionId ?? "")}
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
        <div
          data-agent-pane-notice=""
          className="border-border/70 shrink-0 border-b px-3.5 py-2"
        >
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
        <InlineErrorBanner
          data-agent-pane-notice=""
          tone="warning"
          className="text-foreground/90 shrink-0 rounded-none border-x-0 border-t-0 px-3.5 py-2"
        >
          {t(customErrorMessages["agent_sessions:partial"])}
        </InlineErrorBanner>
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
                c.result.unfilteredTotal > 0 ? (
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
              <p
                data-agent-pane-notice=""
                className="app-description border-border/60 bg-muted/30 shrink-0 border-b px-3.5 py-1.5"
              >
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
                topInset={topInset}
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
            <div
              data-agent-pane-footer=""
              className="border-border/70 bg-canvas/35 flex h-9 shrink-0 items-center justify-between gap-2 border-t px-3"
            >
              {c.firstOffset > 0 ? (
                <Button
                  variant={liquid ? "outline" : "ghost"}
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

      <MaterialScrollEdges
        namespace="agent-pane-scroll"
        bottom={
          !!c.result &&
          !(encrypted && (onlyChat || !c.result.total) && !readableMatch)
        }
      />
      {canDelete ? (
        <AlertDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!mutating) setDeleteOpen(open);
          }}
        >
          <AlertDialogContent data-agent-delete-dialog="">
            <AlertDialogHeader>
              <AlertDialogTitle>
                <Trans>确认删除</Trans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <Trans>
                  将通过 {agentLabel} 官方 CLI 永久删除此会话，删除后无法恢复。
                </Trans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div
              data-agent-delete-summary=""
              className="bg-muted/50 border-border/70 flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs"
            >
              <p className="text-foreground truncate font-medium">
                {session.title || <Trans>无标题会话</Trans>}
              </p>
              {session.sessionId ? (
                <p className="text-muted-foreground truncate font-mono text-[11px]">
                  {session.sessionId}
                </p>
              ) : null}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={mutating}>
                <Trans>取消</Trans>
              </AlertDialogCancel>
              <Button
                variant={liquid ? "default" : "destructive"}
                disabled={mutating}
                onClick={() => void runAction("delete")}
              >
                {mutating ? <Spinner className="size-3.5" /> : null}
                <Trans>删除</Trans>
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </section>
  );
}

export function SessionDetailEmpty() {
  return (
    <section
      data-agent-detail-empty=""
      className="bg-background hidden min-h-0 min-w-0 items-center justify-center p-6 @[44rem]/session:flex"
    >
      <StateView
        kind="empty"
        icon={<MessagesSquare className="size-4" />}
        title={<Trans>选择一个会话</Trans>}
        description={<Trans>在左侧列表选择任意会话以浏览对话记录</Trans>}
      />
    </section>
  );
}
