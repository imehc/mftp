import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";

import AppPageLayout from "~/components/AppPageLayout";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { agentName } from "./agents";
import { AgentSessionsMaterial } from "./AgentSessionsMaterial";
import { SessionDetail, SessionDetailEmpty } from "./SessionDetail";
import { SessionFilters } from "./SessionFilters";
import { SessionResults } from "./SessionResults";
import { SessionSources } from "./SessionSources";
import { SessionViewControls } from "./SessionViewControls";
import { useAgentSessions } from "./use-agent-sessions";

function AgentSessionsTool() {
  const { t } = useLingui();
  const c = useAgentSessions();
  const desktop = useDesktopLayout();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [onlyChat, setOnlyChat] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const sizes = new Map(
    c.storage.data?.items.map((item) => [item.key, item.bytes]) ?? [],
  );
  const failure = c.refreshError ?? c.sources.error ?? c.error;
  const issues = [...(c.snapshot?.issues ?? []), ...(c.page?.issues ?? [])];
  const progress = c.progress;
  const source = progress ? agentName(progress.agent) : "";
  const processed = progress?.processed;
  const total = progress?.total;

  const actions = (
    <div
      data-agent-actions=""
      data-material-paint-region=""
      className="flex items-center gap-1"
    >
      <Button
        variant={liquid ? "outline" : "ghost"}
        size={liquid ? "icon" : "icon-sm"}
        aria-label={t({
          message: "刷新记录",
          comment: "搜索工具栏刷新按钮，重新读取本机 agent 会话目录",
        })}
        title={t({
          message: "刷新记录",
          comment: "搜索工具栏刷新按钮，重新读取本机 agent 会话目录",
        })}
        disabled={
          c.refreshing || c.sources.isFetching || c.mutatingKey !== null
        }
        onClick={() => void c.refresh()}
      >
        <RefreshCw
          className={cn(
            (c.refreshing || c.sources.isFetching) &&
              "motion-safe:animate-spin",
          )}
        />
      </Button>
      <SessionViewControls
        onlyChat={onlyChat}
        expanded={expanded}
        onOnlyChatChange={(value) => {
          setOnlyChat(value);
          if (value) setExpanded(false);
        }}
        onExpandedChange={(value) => {
          setExpanded(value);
          if (value) setOnlyChat(false);
        }}
      />
    </div>
  );

  return (
    <AgentSessionsMaterial>
      <AppPageLayout
        liquidToolbar
        title={<Trans>Agent 会话</Trans>}
        width="full"
        scroll="content"
        contentDensity="compact"
        horizontalScroll={!liquid}
        contentClassName="@container/session"
        desktopHeaderMode="title-only"
        actions={desktop ? undefined : actions}
      >
        <div
          data-agent-filters=""
          data-search-toolbar=""
          data-liquid-toolbar=""
          data-window-toolbar={desktop ? "" : undefined}
          data-tauri-drag-region={desktop ? "deep" : undefined}
          data-material-paint-region=""
          className="flex min-w-0 shrink-0 items-center gap-2"
        >
          <SessionFilters controller={c} />
          {desktop ? actions : null}
        </div>

        {failure ? (
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  c.sources.error
                    ? void c.sources.refetch()
                    : c.error
                      ? c.retry()
                      : void c.refresh()
                }
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(failure, t)}
          </InlineErrorBanner>
        ) : null}

        {c.storage.error ? (
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={() => void c.storage.refetch()}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            <Trans>存储占用统计失败</Trans> ·{" "}
            {describeError(c.storage.error, t)}
          </InlineErrorBanner>
        ) : null}

        {issues.length > 0 ? (
          <div
            role="status"
            className="border-warning/35 bg-warning/8 text-foreground flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-5"
          >
            <TriangleAlert
              aria-hidden
              className="text-warning my-[3px] size-3.5 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <span className="font-medium">
                <Trans>部分来源无法读取</Trans>
              </span>
              <details className="mt-1">
                <summary className="text-muted-foreground hover:text-foreground cursor-pointer select-none">
                  <Trans comment="查看会话扫描失败或超限的来源文件">
                    查看原因
                  </Trans>
                </summary>
                <div className="mt-1.5 flex flex-col gap-1 font-mono text-[11px]">
                  {issues.map((issue, index) => (
                    <p
                      key={index}
                      className="text-muted-foreground [overflow-wrap:anywhere]"
                    >
                      {issue.path} · {describeError(issue.error, t)}
                    </p>
                  ))}
                </div>
              </details>
            </div>
          </div>
        ) : null}

        {c.storage.data?.complete === false ? (
          <div
            role="status"
            className="border-warning/30 bg-warning/8 text-foreground flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs"
          >
            <TriangleAlert
              aria-hidden
              className="text-warning size-3.5 shrink-0"
            />
            <span className="text-muted-foreground">
              <Trans>部分会话占用未能计量，已显示可确认的记录大小。</Trans>
            </span>
          </div>
        ) : null}

        {c.sources.isPending && !c.snapshot ? (
          <StateView
            kind="loading"
            className="min-h-64 flex-1"
            title={<Trans>正在扫描本机会话</Trans>}
            description={
              progress ? (
                <span className="tabular-nums">
                  {total === null ? (
                    <Trans>正在查找 {source} 会话…</Trans>
                  ) : (
                    <Trans>
                      正在读取 {source} · 已处理 {processed} / {total} 条
                    </Trans>
                  )}
                </span>
              ) : undefined
            }
          />
        ) : (
          c.snapshot && (
            <div
              data-agent-workspace=""
              data-material-paint-region=""
              className="border-border bg-background grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-xl border @[44rem]/session:grid-cols-[20rem_minmax(0,1fr)] @[56rem]/session:grid-cols-[15rem_20rem_minmax(0,1fr)]"
            >
              <SessionSources
                snapshot={c.snapshot}
                selected={c.agent}
                onSelect={c.setAgent}
                storage={c.storage.data?.sources}
              />
              <div className="contents">
                <div
                  className={cn(
                    "flex min-h-0 flex-col *:flex-1",
                    c.selected && "hidden @[44rem]/session:flex",
                  )}
                >
                  <SessionResults
                    key={c.criteria}
                    updating={c.updating}
                    page={c.page}
                    selected={c.selected?.key ?? null}
                    busy={c.busy}
                    searchProgress={c.searchProgress}
                    filtered={c.filtered}
                    loadError={!!c.error}
                    onSelect={c.setSelected}
                    onLoadMore={c.loadMore}
                    onClear={c.clearFilters}
                    sizes={sizes}
                  />
                </div>
                {c.selected ? (
                  <SessionDetail
                    key={`${c.snapshot.generation}:${c.selected.key}`}
                    session={c.selected}
                    generation={c.snapshot.generation}
                    search={c.search}
                    onlyChat={onlyChat}
                    expanded={expanded}
                    partialNotified={issues.some(
                      (issue) => issue.path === c.selected?.path,
                    )}
                    mutating={c.mutatingKey === c.selected.key}
                    onMutate={c.mutateSession}
                    onOnlyChatChange={setOnlyChat}
                    onClose={() => c.setSelected(null)}
                  />
                ) : (
                  <SessionDetailEmpty />
                )}
              </div>
            </div>
          )
        )}
      </AppPageLayout>
    </AgentSessionsMaterial>
  );
}

export default withLiquidPage(AgentSessionsTool);
