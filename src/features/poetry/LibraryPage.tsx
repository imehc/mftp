import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  Shuffle,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Group, Panel, usePanelRef } from "react-resizable-panels";

import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { StateView } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { SidebarDividerRail } from "~/components/workbench/SidebarDivider";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { BackLink } from "~/features/navigation/BackLink";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { AuthorSummary, PoemSummary } from "~/types";

import AuthorDirectory from "./components/AuthorDirectory";
import CollectionFilter, {
  CollectionShelf,
} from "./components/CollectionFilter";
import DailyPoemLink from "./components/DailyPoemLink";
import LibraryWelcomePane from "./components/LibraryWelcomePane";
import PoemCard from "./components/PoemCard";
import PoemDetailPane from "./components/PoemDetail";
import PoemList from "./components/PoemList";
import PoetryReadError from "./components/PoetryReadError";
import SearchBar from "./components/SearchBar";
import { usePoetryLibrary } from "./hooks/use-poetry-library";
import PoetryPage, { useDesktopPoetryMaterial } from "./PoetryPage";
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

function LibraryPage({
  search,
  onViewChange,
  onSearchChange,
  onOpenPoem,
}: LibraryPageProps) {
  const { t } = useLingui();
  const narrow = !useDesktopLayout();
  const liquid = useDesktopPoetryMaterial();
  const wideLiquid = liquid && !narrow;
  const { ref: listRoot, topInset } = useMaterialScroll(liquid, {
    namespace: "poetry-list",
    shellSelector: "[data-poetry-directory]",
    scrollerSelector: '[role="list"]',
    topSelector: "[data-directory-bar]",
  });
  const [browseTab, setBrowseTab] = useState<BrowseTab>("poems");
  const [authorKeyword, setAuthorKeyword] = useState("");
  const [selectedAuthor, setSelectedAuthor] = useState<{
    name: string;
    dynasty?: string;
    desc?: string;
  } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const sidebarPanelRef = usePanelRef();

  // 分割线驱动二态折叠，阅读区与译文草稿保持挂载。
  useEffect(() => {
    if (narrow) return;
    if (sidebarCollapsed) sidebarPanelRef.current?.collapse();
    else sidebarPanelRef.current?.expand();
  }, [sidebarCollapsed, narrow, sidebarPanelRef]);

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
    <Button variant={wideLiquid ? "outline" : "ghost"} size="icon-sm" asChild>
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
      <PoetryPage page="library">
        <ToolPageHeader
          liquidToolbar
          desktopMode={liquid ? "title-only" : "default"}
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
      </PoetryPage>
    );
  }

  const listPane = (
    <div
      ref={liquid ? listRoot : undefined}
      data-poetry-directory={liquid ? "" : undefined}
      className="workbench-pane bg-canvas/50 flex h-full min-h-0 flex-col"
    >
      <div
        data-search-toolbar={liquid ? "" : undefined}
        data-liquid-toolbar=""
        data-directory-bar={liquid ? "" : undefined}
        data-tauri-drag-region={wideLiquid ? "deep" : undefined}
        className={
          liquid
            ? "poetry-browse flex flex-wrap items-center justify-between"
            : "border-border/80 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3"
        }
      >
        <Tabs
          value={browseTab}
          onValueChange={(value) => setBrowseTab(value as BrowseTab)}
          className="gap-0"
        >
          <TabsList
            variant={liquid ? "default" : "line"}
            size={liquid ? "md" : undefined}
            className={liquid ? undefined : "h-11"}
          >
            <TabsTrigger value="poems" className="px-2.5 text-xs">
              <Trans>作品</Trans>
            </TabsTrigger>
            <TabsTrigger value="authors" className="px-2.5 text-xs">
              <Trans>作者</Trans>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {liquid ? (
          <CollectionFilter collections={installedCollections} />
        ) : activeCollectionIds.length > 0 ? (
          <button
            type="button"
            onClick={() => clearCollectionFilter()}
            className="text-muted-foreground hover:text-foreground min-h-9 cursor-pointer rounded px-2 text-xs transition-colors md:min-h-0 md:px-0 md:text-[11px]"
          >
            <Trans>清除筛选</Trans>
          </button>
        ) : null}
      </div>

      {!liquid ? <CollectionShelf collections={installedCollections} /> : null}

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
            <div
              data-directory-bar={liquid ? "" : undefined}
              data-search-toolbar={liquid ? "" : undefined}
              className={
                liquid
                  ? "poetry-author-filter flex items-center justify-between"
                  : "border-border/75 bg-primary/5 flex shrink-0 items-start justify-between gap-2 border-b px-3 py-2"
              }
            >
              <div className="min-w-0 flex-1">
                <div
                  className={
                    liquid
                      ? "flex min-w-0 items-center gap-2"
                      : "flex items-center gap-1.5"
                  }
                >
                  <UserRound
                    className="text-primary size-3.5 shrink-0"
                    aria-hidden
                  />
                  {selectedAuthor.dynasty ? (
                    liquid ? (
                      <Badge variant="secondary">
                        {selectedAuthor.dynasty}
                      </Badge>
                    ) : (
                      <span className="border-primary/25 bg-primary/8 text-primary/90 rounded border px-1 text-[10px] leading-4 font-medium">
                        {selectedAuthor.dynasty}
                      </span>
                    )
                  ) : null}
                  <span
                    className={
                      liquid
                        ? "truncate text-sm font-medium"
                        : "truncate text-xs font-medium"
                    }
                  >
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
                variant={liquid ? "outline" : "ghost"}
                size={liquid ? "icon-sm" : "icon-xs"}
                aria-label={t`清除筛选`}
                title={liquid ? undefined : t`清除筛选`}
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
                  action={
                    liquid ? (
                      <Button
                        variant="soft"
                        size="sm"
                        onClick={() => setInput("")}
                      >
                        <Trans>清除搜索</Trans>
                      </Button>
                    ) : undefined
                  }
                />
              ) : null}
            </div>
          ) : (
            <>
              {!wideLiquid &&
              !activeCollectionIds.length &&
              !selectedAuthor &&
              daily ? (
                <DailyPoemLink
                  poem={daily}
                  active={daily.uid === search.poem}
                  onSelect={handleSelect}
                />
              ) : null}
              <div className="min-h-0 flex-1">
                <PoemList
                  topInset={topInset}
                  resetKey={`browse:${activeCollectionIds.join(",")}:${selectedAuthor?.name ?? ""}`}
                  collectionIds={activeCollectionIds}
                  author={selectedAuthor?.name ?? null}
                  selectedUid={search.poem}
                  onSelect={handleSelect}
                  scrollStorageKey="mftp-poetry-mobile-scroll"
                />
              </div>
            </>
          )}
        </>
      )}
      {liquid ? <MaterialScrollEdges namespace="poetry-list" /> : null}
    </div>
  );

  const detailPane = (
    <div
      key={detail?.uid ?? (search.poem ? "loading" : "welcome")}
      className="workbench-pane bg-background motion-safe:animate-in fade-in h-full duration-150 motion-reduce:animate-none"
    >
      {wideLiquid && search.poem && (!detail || detailLoading) ? (
        <div
          data-window-toolbar=""
          data-liquid-toolbar=""
          className="flex justify-end px-4"
        >
          {manageLink}
        </div>
      ) : null}
      {detailError ? (
        <PoetryReadError error={detailError} onRetry={retryDetail} />
      ) : null}
      {detailError && !detail ? null : !search.poem && !narrow ? (
        <LibraryWelcomePane
          manageLink={manageLink}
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
          manageLink={wideLiquid ? manageLink : undefined}
          settingsInHeader={false}
          detail={detail}
          loading={detailLoading}
          fontSize={fontSize}
          lineHeight={lineHeight}
          onFontSizeChange={setFontSize}
          onLineHeightChange={setLineHeight}
          onRandom={() => void handleRandom(handleSelect)}
          onBrowseAuthor={(name) => openAuthorWorks(name)}
          returnQuery={search.q}
          returnPage="library"
          view={search.view}
          onViewChange={onViewChange}
        />
      )}
    </div>
  );

  return (
    <PoetryPage page="library">
      <ToolPageHeader
        liquidToolbar
        desktopMode={liquid ? "title-only" : "default"}
        showHome={false}
        title={<Trans>古诗词</Trans>}
        leading={
          narrow && search.poem ? (
            <Button variant="ghost" size="icon-sm" asChild>
              <BackLink
                to="/library"
                search={{ q: search.q, view: search.view }}
                aria-label={t`返回列表`}
                title={t`返回列表`}
              >
                <ArrowLeft />
              </BackLink>
            </Button>
          ) : undefined
        }
        trailing={
          <>
            {!(narrow && search.poem) ? (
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
            ) : null}
            {manageLink}
          </>
        }
      />
      {narrow ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          {search.poem ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1">{detailPane}</div>
            </div>
          ) : (
            listPane
          )}
        </div>
      ) : (
        <Group
          orientation="horizontal"
          disabled
          className="panel-group min-h-0 flex-1 overflow-hidden"
        >
          <Panel
            panelRef={sidebarPanelRef}
            id="library-list"
            defaultSize={wideLiquid ? "31%" : "28"}
            minSize={wideLiquid ? "14rem" : "22"}
            maxSize={wideLiquid ? "44%" : "44"}
            collapsedSize="0px"
            collapsible
            onResize={(size, _id, previousSize) => {
              if (!previousSize) return;
              const collapsed =
                sidebarPanelRef.current?.isCollapsed() ?? size.inPixels <= 1;
              if (collapsed !== sidebarCollapsed) {
                setSidebarCollapsed(collapsed);
              }
            }}
            className="h-full overflow-hidden"
          >
            <div
              inert={sidebarCollapsed || undefined}
              aria-hidden={sidebarCollapsed || undefined}
              className="h-full min-w-56 transition-opacity duration-200 motion-reduce:transition-none"
              style={{ opacity: sidebarCollapsed ? 0 : 1 }}
            >
              {listPane}
            </div>
          </Panel>
          <SidebarDividerRail
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((value) => !value)}
            label={sidebarCollapsed ? t`展开作品列表` : t`收起作品列表`}
          />
          <Panel
            id="library-detail"
            defaultSize={wideLiquid ? "69%" : "72"}
            minSize="45"
          >
            {detailPane}
          </Panel>
        </Group>
      )}
    </PoetryPage>
  );
}

export default withLiquidPage(LibraryPage);
