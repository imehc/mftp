import { Trans, useLingui } from "@lingui/react/macro";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import { MessagesSquare } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import type {
  AgentSessionPage,
  AgentSessionQueryProgress,
  AgentSessionSummary,
} from "~/bindings";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { StateView } from "~/components/workbench";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useVirtualScrollMargin } from "~/components/workbench/use-virtual-scroll-margin";
import { formatBytes } from "~/lib/format";
import { useVirtualizerFontSize } from "~/lib/root-font-size";

import { AgentIcon, agentName } from "./agents";
import { useAgentPaneScroll } from "./AgentSessionsMaterial";

const emptyItems: AgentSessionSummary[] = [];

interface Props {
  updating?: boolean;
  page: AgentSessionPage | null;
  selected: string | null;
  busy: boolean;
  searchProgress?: AgentSessionQueryProgress | null;
  filtered: boolean;
  loadError: boolean;
  onSelect: (session: AgentSessionSummary) => void;
  onLoadMore: () => void;
  onClear: () => void;
  sizes?: ReadonlyMap<string, number | null>;
}

export function SessionResults({
  page,
  updating,
  selected,
  busy,
  searchProgress,
  filtered,
  loadError,
  onSelect,
  onLoadMore,
  onClear,
  sizes,
}: Props) {
  const { i18n, t } = useLingui();
  const [scroll, setScroll] = useState<HTMLDivElement | null>(null);
  const { ref, topInset, liquid } = useAgentPaneScroll();
  const { ref: contentRef, margin } = useVirtualScrollMargin(
    scroll,
    liquid,
    topInset,
  );
  const items = page?.items ?? emptyItems;
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroll,
    scrollMargin: margin,
    scrollPaddingStart: topInset,
    getItemKey: (index) => items[index].key,
    estimateSize: () => 112,
    overscan: 5,
  });
  useVirtualizerFontSize(virtualizer);
  // 按稳定 key 保留已测行高；扫描更新或追加分页时清空缓存会让未变尺寸的已挂载行退回估算值并重叠。
  // 按首个可见会话恢复位置，避免后台完成重排时跳到另一行。
  const anchor = useRef<{
    key: string;
    inset: number;
    generation: string;
  } | null>(null);
  const generation = page?.generation;
  useLayoutEffect(() => {
    const previous = anchor.current;
    if (!previous || previous.generation === generation) return;
    const index = items.findIndex((item) => item.key === previous.key);
    if (index < 0) return;
    anchor.current = null;
    virtualizer.scrollToIndex(index, { align: "start" });
    virtualizer.scrollBy(previous.inset);
  }, [generation, items, virtualizer]);

  function rememberPosition() {
    const top = (scroll?.scrollTop ?? 0) + topInset;
    const first = virtualizer.getVirtualItems().find((row) => row.end > top);
    anchor.current =
      first && generation && top > 0
        ? { key: items[first.index].key, inset: top - first.start, generation }
        : null;
  }

  const date = new Intl.DateTimeFormat(i18n.locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const scanned = searchProgress?.scanned;
  const searchTotal = searchProgress?.total;

  return (
    <section
      ref={ref}
      data-agent-results=""
      data-agent-scroll-pane=""
      className="border-border bg-canvas/35 flex min-h-0 min-w-0 flex-col @[44rem]/session:border-r"
    >
      <div
        data-agent-pane-fixed=""
        className="border-border/80 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3"
      >
        <h2 className="text-xs font-semibold tracking-wide">
          <Trans comment="会话检索结果列表标题">会话</Trans>
        </h2>
        <span className="app-description tabular-nums" role="status">
          {updating ? (
            <Trans>正在更新…</Trans>
          ) : busy && searchProgress ? (
            <Trans comment="全文搜索耗时超过阈值时的实时扫描计数">
              已扫描 {scanned} / {searchTotal}
            </Trans>
          ) : busy ? (
            <Spinner className="size-3.5" />
          ) : null}
        </span>
      </div>

      <div
        ref={setScroll}
        data-agent-pane-scroller=""
        onScroll={rememberPosition}
        className="app-scroll-safe-end relative min-h-0 flex-1 overflow-auto overscroll-y-contain"
      >
        {items.length ? (
          <div
            ref={contentRef}
            style={{ height: virtualizer.getTotalSize(), position: "relative" }}
          >
            {virtualizer.getVirtualItems().map((row) => {
              const session = items[row.index];
              const bytes = sizes?.get(session.key);
              const isSelected = selected === session.key;
              return (
                <button
                  key={session.key}
                  ref={virtualizer.measureElement}
                  data-index={row.index}
                  data-selection-source=""
                  data-material-control={liquid && isSelected ? "" : undefined}
                  type="button"
                  onClick={() => onSelect(session)}
                  aria-pressed={isSelected}
                  data-selected={isSelected}
                  className={cn(
                    "agent-session-row border-border/60 hover:bg-accent/55 focus-visible:ring-ring absolute top-0 left-0 flex w-full cursor-pointer flex-col gap-1 border-b px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset",
                    `agent-${session.agent}`,
                  )}
                  style={{ transform: `translateY(${row.start - margin}px)` }}
                >
                  {liquid && isSelected ? (
                    <MaterialLayer variant="selection" />
                  ) : null}
                  <div className="flex min-w-0 items-center gap-1.5">
                    <AgentIcon agent={session.agent} />
                    <span className="text-muted-foreground truncate text-[11px]">
                      {agentName(session.agent)}
                    </span>
                    {session.archived ? (
                      <span className="bg-muted text-muted-foreground shrink-0 rounded px-1 py-0.25 text-[10px]">
                        <Trans>已归档</Trans>
                      </span>
                    ) : null}
                    <time
                      dateTime={new Date(session.updatedAt).toISOString()}
                      className="text-muted-foreground ml-auto shrink-0 font-mono text-[11px] tabular-nums"
                    >
                      {date.format(session.updatedAt)}
                    </time>
                  </div>
                  <span className="line-clamp-2 text-[13px] leading-snug font-medium">
                    {session.title || <Trans>无标题会话</Trans>}
                  </span>
                  {session.preview ? (
                    <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
                      {session.preview}
                    </p>
                  ) : null}
                  <div className="app-description flex min-w-0 items-center justify-between gap-2 pt-0.5 text-[11px]">
                    <span className="min-w-0 truncate font-mono opacity-80">
                      {session.sessionId ?? <Trans>未记录 session ID</Trans>}
                    </span>
                    <span
                      data-slot="session-storage-size"
                      className="app-description text-muted-foreground flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums"
                      title={
                        bytes === null
                          ? t`共享存储无法独立计量`
                          : bytes === undefined
                            ? t`会话存储占用尚未计量`
                            : t`会话存储占用`
                      }
                    >
                      <span aria-hidden="true">·</span>
                      {bytes === null ? (
                        <Trans comment="会话存储在共享数据库等容器中，无法给出单独的文件大小">
                          无法独立计量
                        </Trans>
                      ) : bytes === undefined ? (
                        "—"
                      ) : (
                        formatBytes(bytes)
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <StateView
            kind={busy || updating ? "loading" : "empty"}
            className="min-h-64"
            icon={<MessagesSquare className="size-4" />}
            title={
              busy || updating ? (
                <Trans>正在检索会话</Trans>
              ) : filtered ? (
                <Trans>没有匹配的会话</Trans>
              ) : (
                <Trans>暂无会话记录</Trans>
              )
            }
            description={
              busy && searchProgress ? (
                <span className="tabular-nums">
                  <Trans comment="全文搜索耗时超过阈值时的实时扫描计数">
                    已扫描 {scanned} / {searchTotal}
                  </Trans>
                </span>
              ) : undefined
            }
            action={
              filtered && !busy && !updating ? (
                <Button variant="soft" size="sm" onClick={onClear}>
                  <Trans>清除筛选</Trans>
                </Button>
              ) : undefined
            }
          />
        )}
        <ScrollLoadTrigger
          enabled={!!page && page.nextOffset !== null && !busy && !loadError}
          cursor={page?.nextOffset ?? 0}
          onLoadMore={onLoadMore}
        />
      </div>
      <MaterialScrollEdges namespace="agent-pane-scroll" />
    </section>
  );
}
