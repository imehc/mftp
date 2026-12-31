import { Trans, useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { BookOpen } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { useVirtualScrollMargin } from "~/components/workbench/use-virtual-scroll-margin";
import { describeError } from "~/lib/errors";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import type { PoemSummary } from "~/types";

import { usePoetryLiquid } from "../poetry-material";
import { browseQuery } from "../queries";
import PoemCard from "./PoemCard";

interface PoemListProps {
  /** 改变此 key 会重置列表（筛选 / 范围 / 查询发生变化）。 */
  topInset?: number;
  resetKey: string;
  query?: string;
  collectionIds: string[];
  author?: string | null;
  selectedUid?: string;
  onSelect: (uid: string) => void;
  onItemsChange?: (items: PoemSummary[]) => void;
  onCountChange?: (count: number | null) => void;
  /** 移动端详情返回时恢复列表滚动锚点。 */
  scrollStorageKey?: string;
}

/**
 * 基于游标分页、虚拟化的诗词列表。每次滚动加载一页；
 * 绝不一次拉取整库（25 万余首宋词必须保持惰性加载）。
 */
export default function PoemList({
  topInset = 0,
  resetKey,
  query,
  collectionIds,
  author = null,
  selectedUid,
  onSelect,
  onItemsChange,
  onCountChange,
  scrollStorageKey,
}: PoemListProps) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const { ref: contentRef, margin } = useVirtualScrollMargin(
    scroller,
    liquid,
    topInset,
  );
  const browse = useInfiniteQuery(browseQuery(collectionIds, author));
  const state = {
    items: browse.data?.pages.flatMap((page) => page.items) ?? [],
    exhausted: !browse.isPending && !browse.hasNextPage,
  };
  const loading = browse.isFetching;
  const error = browse.error;
  const loadMore = () =>
    browse.data && !browse.isRefetchError
      ? browse.fetchNextPage({ cancelRefetch: false })
      : browse.refetch({ cancelRefetch: false });
  const restoredScroll = useRef(false);
  // onCountChange / onItemsChange 是属性回调；通过 effect event 读取最新值，
  // 使 effect 只依赖真实数据变化。
  const notifyCountReset = useEffectEvent(() => onCountChange?.(null));
  const notifyItems = useEffectEvent((items: PoemSummary[]) =>
    onItemsChange?.(items),
  );
  useEffect(() => {
    notifyItems(browse.data?.pages.flatMap((page) => page.items) ?? []);
  }, [browse.data]);
  useEffect(() => {
    scroller?.scrollTo({
      top: 0,
    });
    restoredScroll.current = false;
    notifyCountReset();
  }, [resetKey, scroller]);

  useEffect(() => {
    if (
      !scroller ||
      !scrollStorageKey ||
      state.items.length === 0 ||
      restoredScroll.current
    )
      return;
    try {
      const saved = Number(sessionStorage.getItem(scrollStorageKey));
      if (Number.isFinite(saved) && saved > 0) {
        requestAnimationFrame(() => scroller?.scrollTo({ top: saved }));
      }
    } catch {
      // 存储不可用时仍保持列表可读。
    }
    restoredScroll.current = true;
  }, [scroller, scrollStorageKey, state.items.length]);

  const virtualizer = useVirtualizer({
    count: state.items.length + (state.exhausted || error ? 0 : 1),
    getScrollElement: () => scroller,
    estimateSize: () => 62,
    overscan: 8,
    scrollMargin: margin,
    scrollPaddingStart: topInset,
  });
  useVirtualizerFontSize(virtualizer);
  return (
    <div
      ref={setScroller}
      role="list"
      aria-label={t`诗词列表`}
      className="app-scroll-safe-end relative h-full min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
      onScroll={(event) => {
        const el = event.currentTarget;
        if (scrollStorageKey) {
          try {
            sessionStorage.setItem(scrollStorageKey, String(el.scrollTop));
          } catch {
            // 存储不可用时忽略滚动位置持久化。
          }
        }
        const nearBottom =
          el.scrollTop + el.clientHeight >= el.scrollHeight - 240;
        if (nearBottom && !loading && !state.exhausted && !error) {
          void loadMore();
        }
      }}
    >
      <div
        ref={liquid ? contentRef : undefined}
        style={{
          height: virtualizer.getTotalSize(),
          position: "relative",
        }}
      >
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const poem = state.items[virtualRow.index];
          return (
            <div
              key={poem?.uid ?? `loading-${virtualRow.index}`}
              role="listitem"
              ref={virtualizer.measureElement}
              data-index={virtualRow.index}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualRow.start - margin}px)`,
              }}
            >
              {poem ? (
                <PoemCard
                  poem={poem}
                  query={query}
                  active={poem.uid === selectedUid}
                  onSelect={onSelect}
                />
              ) : (
                <div className="text-muted-foreground flex h-14 items-center justify-center text-xs">
                  <Trans>加载中…</Trans>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error ? (
        <div className="p-3">
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={() => void loadMore()}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(error, t)}
          </InlineErrorBanner>
        </div>
      ) : null}
      {!error && state.exhausted && state.items.length === 0 ? (
        <StateView
          kind="empty"
          icon={<BookOpen className="size-4" />}
          title={t`没有找到作品`}
          className="py-12"
        />
      ) : null}
    </div>
  );
}
