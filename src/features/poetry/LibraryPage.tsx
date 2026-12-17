import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  Shuffle,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { StateView } from "~/components/workbench";
import { BackLink } from "~/features/navigation/BackLink";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { AuthorSummary, PoemSummary } from "~/types";

import AuthorDirectory from "./components/AuthorDirectory";
import DailyPoemLink from "./components/DailyPoemLink";
import LibraryWelcomePane from "./components/LibraryWelcomePane";
import PoemCard from "./components/PoemCard";
import PoemDetailPane from "./components/PoemDetail";
import PoemList from "./components/PoemList";
import PoetryReadError from "./components/PoetryReadError";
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

type BrowseTab = "poems" | "authors";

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
    <div className="app-scroll-safe-end h-full overflow-y-auto" role="list">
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
  const narrow = !useDesktopLayout();
  const [browseTab, setBrowseTab] = useState<BrowseTab>("poems");
  const [authorKeyword, setAuthorKeyword] = useState("");
  const [selectedAuthor, setSelectedAuthor] = useState<{
    name: string;
    dynasty?: string;
    desc?: string;
  } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [browseItems, setBrowseItems] = useState<PoemSummary[]>([]);

  const toggleCollection = usePoetryStore((s) => s.toggleCollection);
  const setActiveCollectionIds = usePoetryStore(
    (s) => s.setActiveCollectionIds,
  );
  const clearCollectionFilter = usePoetryStore((s) => s.clearCollectionFilter);
  const setScope = usePoetryStore((s) => s.setSearchScope);
  const history = usePoetryStore((s) => s.searchHistory);
  const removeHistory = usePoetryStore((s) => s.removeSearchHistory);
  const clearHistory = usePoetryStore((s) => s.clearSearchHistory);
  const fontSize = usePoetryStore((s) => s.fontSize);
  const lineHeight = usePoetryStore((s) => s.lineHeight);
  const setFontSize = usePoetryStore((s) => s.setFontSize);
  const setLineHeight = usePoetryStore((s) => s.setLineHeight);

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

  const installedCollections = collections.filter(
    (collection) => collection.installed,
  );
  const navItems = isSearching ? (results ?? []) : browseItems;
  const currentIndex = search.poem
    ? navItems.findIndex((item) => item.uid === search.poem)
    : -1;
  const prevUid = currentIndex > 0 ? navItems[currentIndex - 1]?.uid : null;
  const nextUid =
    currentIndex >= 0 && currentIndex < navItems.length - 1
      ? navItems[currentIndex + 1]?.uid
      : null;

  function openAuthorWorks(author: AuthorSummary | string) {
    if (typeof author === "string") {
      setSelectedAuthor({ name: author });
    } else {
      setSelectedAuthor({
        name: author.name,
        dynasty: author.dynasty,
        desc: author.desc,
      });
    }
    setInput("");
    setBrowseTab("poems");
    setSidebarCollapsed(false);
  }

  function focusCollection(id: string) {
    setActiveCollectionIds([id]);
    setSelectedAuthor(null);
    setInput("");
    setBrowseTab("poems");
    setSidebarCollapsed(false);
  }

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
        <StateView
          kind="empty"
          className="flex-1"
          icon={<BookMarked className="size-4" />}
          title={
            <Trans comment="诗词库在未下载任何语料合集时的空状态">
              暂无已下载语料
            </Trans>
          }
          description={
            <Trans comment="指向标题栏的数据管理入口">
              在数据管理页下载合集。
            </Trans>
          }
          action={
            <Button variant="soft" size="sm" asChild>
              <Link to="/library/manage">
                <Trans>前往下载合集</Trans>
              </Link>
            </Button>
          }
        />
      </main>
    );
  }

  const collectionShelf =
    installedCollections.length > 1 ? (
      <div className="border-border/75 flex shrink-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto border-b px-3 py-1.5">
        <button
          type="button"
          onClick={() => clearCollectionFilter()}
          className={cn(
            "shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-xs transition-colors",
            activeCollectionIds.length === 0
              ? "bg-primary/12 text-primary font-medium"
              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
        >
          <Trans>全部</Trans>
        </button>
        {installedCollections.map((collection) => {
          const active = activeCollectionIds.includes(collection.id);
          return (
            <button
              key={collection.id}
              type="button"
              onClick={() => toggleCollection(collection.id)}
              title={collection.name}
              className={cn(
                "max-w-32 shrink-0 cursor-pointer truncate rounded-md px-2 py-0.5 text-xs transition-colors",
                active
                  ? "bg-primary/12 text-primary font-medium"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {collection.name}
            </button>
          );
        })}
      </div>
    ) : null;

  const listPane = (
    <div className="bg-canvas/50 flex h-full min-h-0 flex-col">
      {/* 与右侧阅读顶栏严格同高（h-11）的目录导航头 */}
      <div className="border-border/80 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <Tabs
          value={browseTab}
          onValueChange={(value) => setBrowseTab(value as BrowseTab)}
          className="gap-0"
        >
          <TabsList variant="line" className="h-11">
            <TabsTrigger value="poems" className="px-2.5 text-xs">
              <Trans>作品</Trans>
            </TabsTrigger>
            <TabsTrigger value="authors" className="px-2.5 text-xs">
              <Trans>作者</Trans>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {activeCollectionIds.length > 0 ? (
          <button
            type="button"
            onClick={() => clearCollectionFilter()}
            className="text-muted-foreground hover:text-foreground cursor-pointer text-[11px] transition-colors"
          >
            <Trans>清除筛选</Trans>
          </button>
        ) : null}
      </div>

      {collectionShelf}

      {collectionsError ? (
        <PoetryReadError error={collectionsError} onRetry={retryCollections} />
      ) : null}

      {browseTab === "authors" ? (
        <AuthorDirectory
          collectionIds={activeCollectionIds}
          keyword={authorKeyword}
          selectedAuthor={selectedAuthor?.name ?? null}
          onKeywordChange={setAuthorKeyword}
          onSelectAuthor={(author) => openAuthorWorks(author)}
        />
      ) : (
        <>
          <SearchBar
            input={input}
            scope={scope}
            history={history}
            onInputChange={setInput}
            onScopeChange={setScope}
            onSubmit={handleSubmit}
            onRemoveHistory={removeHistory}
            onClearHistory={clearHistory}
          />

          {selectedAuthor && !isSearching ? (
            <div className="border-border/75 bg-primary/5 flex shrink-0 items-start justify-between gap-2 border-b px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <UserRound
                    className="text-primary size-3.5 shrink-0"
                    aria-hidden
                  />
                  {selectedAuthor.dynasty ? (
                    <span className="border-primary/25 bg-primary/8 text-primary/90 rounded border px-1 text-[10px] leading-4 font-medium">
                      {selectedAuthor.dynasty}
                    </span>
                  ) : null}
                  <span className="truncate text-xs font-medium">
                    {selectedAuthor.name}
                  </span>
                </div>
                {selectedAuthor.desc ? (
                  <p className="text-muted-foreground mt-0.5 line-clamp-1 text-[11px]">
                    {selectedAuthor.desc}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t`清除筛选`}
                title={t`清除筛选`}
                onClick={() => setSelectedAuthor(null)}
              >
                <X />
              </Button>
            </div>
          ) : null}

          {searchError && isSearching ? (
            <PoetryReadError error={searchError} onRetry={retrySearch} />
          ) : null}

          {(collectionsError && !loadedOnce) ||
          (searchError &&
            isSearching &&
            results === null) ? null : collectionsLoading ||
            (isSearching && searching && results === null) ? (
            <StateView
              kind="loading"
              className="flex-1"
              title={<Trans>正在检索…</Trans>}
            />
          ) : isSearching ? (
            <div className="min-h-0 flex-1">
              {results !== null && results.length > 0 ? (
                <SearchResultList
                  items={results}
                  query={query}
                  selectedUid={search.poem}
                  onSelect={handleSelect}
                />
              ) : results !== null ? (
                <StateView
                  kind="empty"
                  className="h-full"
                  icon={<BookOpen className="size-4" />}
                  title={<Trans>没有找到作品</Trans>}
                />
              ) : null}
            </div>
          ) : (
            <>
              {!activeCollectionIds.length && !selectedAuthor && daily ? (
                <DailyPoemLink
                  poem={daily}
                  active={daily.uid === search.poem}
                  onSelect={handleSelect}
                />
              ) : null}
              <div className="min-h-0 flex-1">
                <PoemList
                  resetKey={`browse:${activeCollectionIds.join(",")}:${selectedAuthor?.name ?? ""}`}
                  collectionIds={activeCollectionIds}
                  author={selectedAuthor?.name ?? null}
                  selectedUid={search.poem}
                  onSelect={handleSelect}
                  onItemsChange={setBrowseItems}
                  scrollStorageKey="mftp-poetry-mobile-scroll"
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );

  const detailPane = (
    <div
      key={detail?.uid ?? (search.poem ? "loading" : "welcome")}
      className="bg-background motion-safe:animate-in fade-in h-full duration-150 motion-reduce:animate-none"
    >
      {detailError ? (
        <PoetryReadError error={detailError} onRetry={retryDetail} />
      ) : null}
      {detailError && !detail ? null : !search.poem && !narrow ? (
        <LibraryWelcomePane
          daily={daily}
          collections={collections}
          onSelectPoem={handleSelect}
          onSelectCollection={focusCollection}
          onRandom={() => void handleRandom(handleSelect)}
        />
      ) : search.poem && !detailLoading && !detail ? (
        <StateView
          kind="empty"
          className="h-full"
          icon={<BookOpen className="size-4" />}
          title={<Trans>没有找到作品</Trans>}
        />
      ) : (
        <PoemDetailPane
          settingsInHeader={false}
          detail={detail}
          loading={detailLoading}
          fontSize={fontSize}
          lineHeight={lineHeight}
          onFontSizeChange={setFontSize}
          onLineHeightChange={setLineHeight}
          onRandom={() => void handleRandom(handleSelect)}
          onPrev={prevUid ? () => handleSelect(prevUid) : null}
          onNext={nextUid ? () => handleSelect(nextUid) : null}
          onBrowseAuthor={(name) => openAuthorWorks(name)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={
            !narrow ? () => setSidebarCollapsed((value) => !value) : undefined
          }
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
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        showHome={false}
        title={<Trans>古诗词</Trans>}
        trailing={
          <>
            <Button
              variant="ghost"
              size={narrow ? "icon-sm" : "sm"}
              onClick={() => void handleRandom(handleSelect)}
              aria-label={t`随机`}
              title={t`随机`}
            >
              <Shuffle data-icon={narrow ? undefined : "inline-start"} />
              {!narrow ? <Trans>随机</Trans> : null}
            </Button>
            {manageLink}
          </>
        }
      />
      {narrow ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          {search.poem ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="border-border/80 flex shrink-0 items-center border-b px-2 py-1">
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
      ) : sidebarCollapsed && search.poem ? (
        <div className="min-h-0 flex-1 overflow-hidden">{detailPane}</div>
      ) : (
        <Group
          orientation="horizontal"
          className="min-h-0 flex-1 overflow-hidden"
        >
          <Panel id="library-list" defaultSize="28" minSize="22" maxSize="44">
            {listPane}
          </Panel>
          <Separator
            className="group/sep bg-border/80 hover:bg-primary/50 focus-visible:bg-primary/60 data-[separator=active]:bg-primary/60 relative w-px shrink-0 transition-colors focus-visible:outline-none"
            aria-label={t`调整双栏宽度`}
          >
            <span
              aria-hidden
              className="absolute -inset-x-1.5 inset-y-0 cursor-col-resize"
            />
          </Separator>
          <Panel id="library-detail" defaultSize="72" minSize="45">
            {detailPane}
          </Panel>
        </Group>
      )}
    </main>
  );
}
