import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookMarked,
  Filter,
  LoaderCircle,
  Shuffle,
  SlidersHorizontal,
} from "lucide-react";
import { Group, Panel, Separator } from "react-resizable-panels";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { BackLink } from "~/features/navigation/BackLink";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { PoemSummary } from "~/types";

import DailyPoemLink from "./components/DailyPoemLink";
import PoemCard from "./components/PoemCard";
import PoemDetailPane from "./components/PoemDetail";
import PoemList from "./components/PoemList";
import PoetryReadError from "./components/PoetryReadError";
import ReadingSettingsPopover from "./components/ReadingSettingsPopover";
import SearchBar from "./components/SearchBar";
import { usePoetryLibrary } from "./hooks/use-poetry-library";
import type { PoetryReadingView } from "./reading-view";
import { usePoetryStore } from "./store/poetry-store";

interface LibraryPageProps {
  search: {
    q?: string;
    poem?: string;
    view?: PoetryReadingView;
  };
  onViewChange: (view: PoetryReadingView) => void;
  onSearchChange: (patch: { q?: string }) => void;
  onOpenPoem: (uid: string) => void;
}

/** 有界搜索结果列表——单页最多约 60 条命中，不做虚拟化。 */
function SearchResultList({
  items,
  query,
  selectedUid,
  onSelect,
}: {
  items: PoemSummary[];
  query: string;
  selectedUid?: string;
  onSelect: (uid: string) => void;
}) {
  return (
    <div
      className="app-scroll-safe-end h-full overflow-y-auto px-2"
      role="list"
    >
      {items.map((poem) => (
        <div key={poem.uid} role="listitem">
          <PoemCard
            poem={poem}
            query={query}
            active={poem.uid === selectedUid}
            onSelect={onSelect}
          />
        </div>
      ))}
    </div>
  );
}

export default function LibraryPage({
  search,
  onViewChange,
  onSearchChange,
  onOpenPoem,
}: LibraryPageProps) {
  const { t } = useLingui();
  // 共用 controller 保留搜索草稿；列表重新挂载时恢复已保存的滚动位置。
  const narrow = !useDesktopLayout();
  const toggleCollection = usePoetryStore((s) => s.toggleCollection);
  const clearCollectionFilter = usePoetryStore((s) => s.clearCollectionFilter);
  const setScope = usePoetryStore((s) => s.setSearchScope);
  const history = usePoetryStore((s) => s.searchHistory);
  const removeHistory = usePoetryStore((s) => s.removeSearchHistory);
  const clearHistory = usePoetryStore((s) => s.clearSearchHistory);
  const fontSize = usePoetryStore((s) => s.fontSize);
  const lineHeight = usePoetryStore((s) => s.lineHeight);
  const setFontSize = usePoetryStore((s) => s.setFontSize);
  const setLineHeight = usePoetryStore((s) => s.setLineHeight);
  // 搜索 / 详情 / 合集行为与移动页共用一个 controller，避免两端漂移。
  const {
    collections,
    activeCollectionIds,
    scope,
    input,
    setInput,
    query,
    isSearching,
    results,
    searching,
    daily,
    detail,
    detailLoading,
    detailError,
    retryDetail,
    installedCount,
    loadedOnce,
    collectionsError,
    collectionsLoading,
    retryCollections,
    searchError,
    retrySearch,
    handleSelect,
    handleSubmit,
    handleRandom,
  } = usePoetryLibrary({ search, onSearchChange, onOpenPoem });
  const manageLink = (
    <Button variant="ghost" size="icon-sm" asChild>
      <Link
        aria-label={t`数据管理`}
        title={t`数据管理`}
        to="/library/manage"
        search={{ q: search.q, poem: search.poem, view: search.view }}
      >
        <SlidersHorizontal data-icon="inline-start" />
      </Link>
    </Button>
  );
  if (loadedOnce && installedCount === 0) {
    return (
      <main
        data-bottom-inset="scroll"
        className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
      >
        <ToolPageHeader
          showHome={false}
          title={<Trans>古诗词</Trans>}
          trailing={manageLink}
        />
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookMarked />
            </EmptyMedia>
            <EmptyTitle>
              <Trans comment="诗词库在未下载任何语料合集时的空状态">
                暂无已下载语料
              </Trans>
            </EmptyTitle>
            <EmptyDescription>
              <Trans comment="指向标题栏的数据管理入口">
                在数据管理页下载合集。
              </Trans>
            </EmptyDescription>
            <Button variant="soft" size="sm" asChild className="mt-2">
              <Link to="/library/manage">
                <Trans>前往下载合集</Trans>
              </Link>
            </Button>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }
  const searchToolbar = (
    <SearchBar
      input={input}
      scope={scope}
      history={history}
      filterSlot={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`按合集筛选`}
              title={t`按合集筛选`}
            >
              <Filter />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            // 触发器贴在面板最左边，右对齐会把更宽的菜单推出视口，
            // 再被碰撞检测推回来，结果和按钮完全脱钩。
            align="start"
            className="max-h-72 overflow-y-auto"
          >
            <DropdownMenuItem
              disabled={activeCollectionIds.length === 0}
              onSelect={() => clearCollectionFilter()}
            >
              <Trans>全部</Trans>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {collections
              .filter((collection) => collection.installed)
              .map((collection) => (
                <DropdownMenuCheckboxItem
                  key={collection.id}
                  checked={activeCollectionIds.includes(collection.id)}
                  onCheckedChange={() => toggleCollection(collection.id)}
                  onSelect={(event) => event.preventDefault()}
                >
                  {collection.name}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
      onInputChange={setInput}
      onScopeChange={setScope}
      onSubmit={handleSubmit}
      onRemoveHistory={removeHistory}
      onClearHistory={clearHistory}
    />
  );
  const listPane = (
    <div className="flex h-full min-h-0 flex-col">
      {collectionsError ? (
        <PoetryReadError error={collectionsError} onRetry={retryCollections} />
      ) : null}
      {searchError && isSearching ? (
        <PoetryReadError error={searchError} onRetry={retrySearch} />
      ) : null}
      {(collectionsError && !loadedOnce) ||
      (searchError &&
        isSearching &&
        results === null) ? null : collectionsLoading ||
        (isSearching && searching && results === null) ? (
        <div className="text-muted-foreground flex items-center justify-center gap-2 py-8 text-xs">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
          <Trans>正在检索…</Trans>
        </div>
      ) : isSearching ? (
        <>
          <div className="min-h-0 flex-1">
            {results !== null && results.length > 0 ? (
              <SearchResultList
                items={results}
                query={query}
                selectedUid={search.poem}
                onSelect={handleSelect}
              />
            ) : results !== null ? (
              <p className="text-muted-foreground py-10 text-center text-sm">
                <Trans>没有找到作品</Trans>
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <>
          {!activeCollectionIds.length && daily ? (
            <DailyPoemLink poem={daily} onSelect={handleSelect} />
          ) : null}
          <div className="min-h-0 flex-1">
            <PoemList
              resetKey={`browse:${activeCollectionIds.join(",")}`}
              collectionIds={activeCollectionIds}
              selectedUid={search.poem}
              onSelect={handleSelect}
              scrollStorageKey="mftp-poetry-mobile-scroll"
            />
          </div>
        </>
      )}
    </div>
  );
  const detailPane = (
    <div
      key={detail?.uid ?? "empty"}
      className="animate-in fade-in h-full duration-200"
    >
      {detailError ? (
        <PoetryReadError error={detailError} onRetry={retryDetail} />
      ) : null}
      {detailError && !detail ? null : search.poem &&
        !detailLoading &&
        !detail ? (
        <p className="text-muted-foreground p-4 text-center text-sm">
          <Trans>没有找到作品</Trans>
        </p>
      ) : (
        <PoemDetailPane
          settingsInHeader={!narrow}
          detail={detail}
          loading={detailLoading}
          fontSize={fontSize}
          lineHeight={lineHeight}
          onFontSizeChange={setFontSize}
          onLineHeightChange={setLineHeight}
          returnQuery={search.q}
          returnPage="library"
          view={search.view}
          onViewChange={onViewChange}
        />
      )}
    </div>
  );
  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col"
    >
      <ToolPageHeader
        showHome={false}
        title={<Trans>古诗词</Trans>}
        trailing={
          <>
            {!narrow && detail && !detailLoading && !detailError ? (
              <ReadingSettingsPopover
                fontSize={fontSize}
                lineHeight={lineHeight}
                onFontSizeChange={setFontSize}
                onLineHeightChange={setLineHeight}
              />
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => void handleRandom(handleSelect)}
              aria-label={t`随机`}
            >
              <Shuffle data-icon="inline-start" />
            </Button>
            {manageLink}
          </>
        }
      />
      {searchToolbar}
      {narrow ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          {search.poem ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex shrink-0 items-center border-b px-2 py-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className={TOUCH_TARGET_CLASS}
                  asChild
                >
                  <BackLink
                    to="/library"
                    search={{ q: search.q, view: search.view }}
                  >
                    <ArrowLeft data-icon="inline-start" />
                    <Trans>返回列表</Trans>
                  </BackLink>
                </Button>
              </div>
              <div className="min-h-0 flex-1">{detailPane}</div>
            </div>
          ) : (
            listPane
          )}
        </div>
      ) : (
        <Group
          orientation="horizontal"
          className="min-h-0 flex-1 overflow-hidden"
        >
          <Panel id="library-list" defaultSize="30" minSize="20">
            {listPane}
          </Panel>
          <Separator
            className="bg-border w-px shrink-0"
            aria-label={t`调整双栏宽度`}
          />
          <Panel id="library-detail" defaultSize="70" minSize="40">
            {detailPane}
          </Panel>
        </Group>
      )}
    </main>
  );
}
