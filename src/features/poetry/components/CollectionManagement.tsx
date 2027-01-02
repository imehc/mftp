import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  BookMarked,
  Download,
  FolderInput,
  LoaderCircle,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  InlineErrorBanner,
  SearchInput,
  StateView,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { isDesktopPlatform } from "~/lib/platform";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { PoetryCollectionStatus } from "~/types";

import type { usePoetryCollectionsManage } from "../hooks/use-poetry-collections-manage";
import { usePoetryLiquid } from "../poetry-material";

type Controller = ReturnType<typeof usePoetryCollectionsManage>;

type CollectionTab = "all" | "pending" | "installed";

function TierBadge({ tier }: { tier: PoetryCollectionStatus["tier"] }) {
  if (tier === "recommended") {
    return (
      <span className="bg-primary/10 text-primary shrink-0 rounded px-1.5 py-0.5 text-[11px] leading-none font-medium">
        <Trans>推荐</Trans>
      </span>
    );
  }
  if (tier === "default") {
    return (
      <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[11px] leading-none font-medium">
        <Trans>默认</Trans>
      </span>
    );
  }
  return (
    <span className="text-muted-foreground/75 shrink-0 text-[11px] leading-none">
      <Trans>可选</Trans>
    </span>
  );
}

function CollectionRow({
  item,
  controller,
}: {
  item: PoetryCollectionStatus;
  controller: Controller;
}) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const name = item.name;
  const count = item.poemCount;
  const checked = !item.installed && controller.selected.has(item.id);
  const rowClass = cn(
    "group border-border/60 flex min-h-11 items-center gap-3 border-b px-3.5 py-2 transition-colors md:px-4",
    TOUCH_TARGET_CLASS,
  );

  if (item.installed) {
    return (
      <div className={cn(rowClass, "hover:bg-accent/40")}>
        <span
          aria-hidden
          className="bg-primary/70 size-1.5 shrink-0 rounded-full"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 truncate text-sm font-medium">{name}</span>
            {item.dynasty ? (
              <span className="text-muted-foreground shrink-0 text-xs">
                {item.dynasty}
              </span>
            ) : null}
          </div>
          <span className="text-muted-foreground font-mono text-xs tabular-nums md:hidden">
            <Plural value={count} one="# 篇" other="# 篇" />
            {` · ${formatBytes(Math.max(0, item.bytesUsed))}`}
          </span>
        </div>
        <span className="text-muted-foreground hidden shrink-0 font-mono text-xs tabular-nums md:inline">
          <Plural value={count} one="# 篇" other="# 篇" />
          {` · ${formatBytes(Math.max(0, item.bytesUsed))}`}
        </span>
        <Button
          type="button"
          variant={liquid ? "destructive" : "ghost"}
          materialBackdrop={liquid ? "scene" : undefined}
          size="icon-xs"
          disabled={controller.busy}
          aria-label={t`卸载 ${name}`}
          title={t`卸载 ${name}`}
          className={
            liquid
              ? "shrink-0"
              : "text-muted-foreground hover:text-destructive shrink-0 transition-opacity focus-visible:opacity-100 motion-reduce:transition-none md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 pointer-coarse:opacity-100"
          }
          onClick={() => controller.setPendingDelete(item)}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <label
      className={cn(
        rowClass,
        "cursor-pointer",
        checked ? "bg-primary/6 hover:bg-primary/10" : "hover:bg-accent/45",
      )}
    >
      <Checkbox
        checked={checked}
        disabled={controller.busy || controller.loading || !!controller.error}
        onCheckedChange={() => controller.toggle(item.id)}
        aria-label={name}
      />
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
        {item.dynasty ? (
          <span className="text-muted-foreground shrink-0 text-xs">
            {item.dynasty}
          </span>
        ) : null}
      </div>
      <TierBadge tier={item.tier} />
    </label>
  );
}

export function CollectionCatalog({
  controller,
  extrasBusy = false,
  onImportLocal,
  scrollable = false,
}: {
  controller: Controller;
  extrasBusy?: boolean;
  onImportLocal?: () => void;
  scrollable?: boolean;
}) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const [tab, setTab] = useState<CollectionTab>("all");
  const [query, setQuery] = useState("");
  const localDataAvailable = isDesktopPlatform();
  const {
    collections,
    error,
    loading,
    pending,
    installed,
    selectedPendingIds,
    refresh,
  } = controller;

  const normalized = query.trim().toLocaleLowerCase();
  const matches = (item: PoetryCollectionStatus) =>
    !normalized ||
    item.name.toLocaleLowerCase().includes(normalized) ||
    item.dynasty.toLocaleLowerCase().includes(normalized);

  const visiblePending = pending.filter(matches);
  const visibleInstalled = installed.filter(matches);
  const recommendedPendingCount = pending.filter(
    (item) => item.tier === "recommended",
  ).length;
  const showPendingSection = tab !== "installed";
  const showInstalledSection = tab !== "pending";
  const showBatchBar =
    !loading && !error && pending.length > 0 && tab !== "installed";
  const selectedCount = selectedPendingIds.length;
  const importDisabled =
    controller.busy || extrasBusy || loading || !!error || selectedCount === 0;
  const totalVisible =
    (showPendingSection ? visiblePending.length : 0) +
    (showInstalledSection ? visibleInstalled.length : 0);

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        scrollable && "min-h-0 flex-1 overflow-hidden",
      )}
    >
      {/* 极细底线筛选页签 + 同高搜索框 */}
      <div
        data-search-toolbar={liquid ? "" : undefined}
        data-liquid-toolbar=""
        className={
          liquid
            ? "poetry-catalog-search flex flex-wrap items-center gap-2"
            : "border-border/80 flex shrink-0 flex-col gap-2 border-b px-3 pt-1 pb-2 md:flex-row md:items-center md:justify-between md:px-4 md:py-0"
        }
      >
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as CollectionTab)}
          className="gap-0"
        >
          <TabsList
            variant={liquid ? "default" : "line"}
            size={liquid ? "md" : undefined}
            className={liquid ? undefined : "h-10 w-full md:w-auto"}
          >
            <TabsTrigger value="all" className="gap-1.5 px-2.5 text-xs">
              <Trans>全部</Trans>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {collections.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="pending" className="gap-1.5 px-2.5 text-xs">
              <Trans comment="诗词数据管理页中尚未安装的合集筛选标签">
                可下载
              </Trans>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {pending.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="installed" className="gap-1.5 px-2.5 text-xs">
              <Trans>已安装</Trans>
              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                {installed.length}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {liquid ? (
          <SearchInput
            materialVariant="field"
            className="max-w-(--liquid-search-max-width) flex-1 basis-[var(--liquid-search-min-width,10rem)]"
            value={query}
            onValueChange={setQuery}
            placeholder={t`搜索合集`}
            aria-label={t`搜索合集`}
          />
        ) : (
          <div className="min-w-0 md:w-56 md:py-1.5">
            <InputGroup className="border-border/80 bg-muted/35 h-10 md:h-8">
              <InputGroupAddon>
                <Search aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t`搜索合集`}
                aria-label={t`搜索合集`}
                className="text-base md:text-xs"
              />
              {query ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={t`清空搜索`}
                    onClick={() => setQuery("")}
                  >
                    <X />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
          </div>
        )}
      </div>

      {/* 上下文批量选择条：将本地 tar.gz 导入放回其真正依赖的待选合集语境中。 */}
      {showBatchBar ? (
        <div
          className={
            liquid
              ? "flex shrink-0 flex-wrap items-center justify-between gap-2 py-3"
              : "border-border/70 bg-canvas/40 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 md:px-4"
          }
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground text-xs tabular-nums">
              <Trans>已选 {selectedCount} 项</Trans>
            </span>
            <span aria-hidden className="bg-border/80 h-3 w-px" />
            {recommendedPendingCount > 0 ? (
              <Button
                type="button"
                variant={liquid ? "outline" : "ghost"}
                size="xs"
                disabled={controller.busy}
                onClick={() => controller.selectRecommended()}
              >
                <Trans comment="一键勾选推荐的诗词合集">选推荐</Trans>
              </Button>
            ) : null}
            <Button
              type="button"
              variant={liquid ? "outline" : "ghost"}
              size="xs"
              disabled={controller.busy || visiblePending.length === 0}
              onClick={() =>
                controller.selectPendingIds(
                  visiblePending.map((item) => item.id),
                )
              }
            >
              <Trans>全选</Trans>
            </Button>
            {selectedCount > 0 ? (
              <Button
                type="button"
                variant={liquid ? "outline" : "ghost"}
                size="xs"
                disabled={controller.busy}
                onClick={() => controller.clearSelection()}
              >
                <Trans>清空</Trans>
              </Button>
            ) : null}
          </div>

          {localDataAvailable && onImportLocal ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={importDisabled}
              title={
                selectedCount === 0 ? t`请先选择合集` : t`从本地 tar.gz 导入…`
              }
              onClick={onImportLocal}
            >
              <FolderInput data-icon="inline-start" aria-hidden />
              <Trans>从本地 tar.gz 导入…</Trans>
            </Button>
          ) : null}
        </div>
      ) : null}

      <div
        data-poetry-collections={liquid ? "" : undefined}
        className={cn(
          "flex flex-col",
          scrollable &&
            "app-scroll-safe-end min-h-0 flex-1 overflow-y-auto overscroll-y-contain",
        )}
      >
        {error ? (
          <div className="p-3 md:p-4">
            <InlineErrorBanner
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={loading}
                  onClick={() => void refresh()}
                >
                  <Trans comment="重新读取诗词合集列表">重试</Trans>
                </Button>
              }
            >
              <span className="font-medium">
                <Trans>读取失败</Trans>
              </span>
              <span className="text-muted-foreground mt-0.5 block">
                {describeError(error, t)}
              </span>
            </InlineErrorBanner>
          </div>
        ) : loading ? (
          <div
            role="status"
            className="text-muted-foreground flex items-center justify-center gap-2 py-12 text-xs"
          >
            <LoaderCircle
              aria-hidden
              className="size-3.5 motion-safe:animate-spin"
            />
            <Trans>加载中…</Trans>
          </div>
        ) : totalVisible === 0 ? (
          <StateView
            kind="empty"
            className="py-12"
            icon={<BookMarked className="size-4" />}
            title={
              normalized ? (
                <Trans>没有找到作品</Trans>
              ) : tab === "pending" ? (
                <Trans>全部合集均已安装。</Trans>
              ) : (
                <Trans>尚未安装合集</Trans>
              )
            }
            action={
              normalized ? (
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  onClick={() => setQuery("")}
                >
                  <Trans>清除筛选</Trans>
                </Button>
              ) : tab === "installed" && pending.length > 0 ? (
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  onClick={() => setTab("pending")}
                >
                  <Trans comment="诗词数据管理页中尚未安装的合集筛选标签">
                    可下载
                  </Trans>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {showPendingSection && visiblePending.length > 0 ? (
              <section
                data-material-panel={liquid ? "" : undefined}
                aria-label={t`可下载合集`}
              >
                {tab === "all" ? (
                  <div className="border-border/60 bg-canvas/55 text-muted-foreground flex h-7.5 items-center gap-1.5 border-b px-3.5 text-[11px] font-medium md:px-4">
                    <Trans>可下载合集</Trans>
                    <span className="font-mono tabular-nums opacity-75">
                      · {visiblePending.length}
                    </span>
                  </div>
                ) : null}
                {visiblePending.map((item) => (
                  <CollectionRow
                    key={item.id}
                    item={item}
                    controller={controller}
                  />
                ))}
              </section>
            ) : null}

            {showInstalledSection && visibleInstalled.length > 0 ? (
              <section
                data-material-panel={liquid ? "" : undefined}
                aria-label={t`已安装`}
              >
                {tab === "all" ? (
                  <div className="border-border/60 bg-canvas/55 text-muted-foreground flex h-7.5 items-center gap-1.5 border-b px-3.5 text-[11px] font-medium md:px-4">
                    <Trans>已安装</Trans>
                    <span className="font-mono tabular-nums opacity-75">
                      · {visibleInstalled.length}
                    </span>
                  </div>
                ) : null}
                {visibleInstalled.map((item) => (
                  <CollectionRow
                    key={item.id}
                    item={item}
                    controller={controller}
                  />
                ))}
              </section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/** 标题栏下载入口：窄屏使用图标与数量角标，宽屏显示文字与数量。 */
export function CollectionDownloadButton({
  count,
  disabled,
  onDownload,
}: {
  count: number;
  disabled: boolean;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  return (
    <Button
      variant={desktop ? "soft" : "ghost"}
      size={desktop ? "sm" : "icon-sm"}
      className={desktop ? undefined : "relative"}
      disabled={disabled}
      aria-label={t`下载所选`}
      title={t`下载所选`}
      onClick={onDownload}
    >
      <Download data-icon={desktop ? "inline-start" : undefined} aria-hidden />
      {desktop ? (
        <>
          <Trans>下载所选</Trans>
          <span className="font-mono text-xs tabular-nums" aria-hidden>
            {count}
          </span>
        </>
      ) : count > 0 ? (
        <Badge
          className="pointer-events-none absolute -end-1 -top-1 min-w-5 px-1 tabular-nums"
          aria-hidden
        >
          {count}
        </Badge>
      ) : null}
    </Button>
  );
}
