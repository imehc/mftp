import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronRight,
  History,
  Play,
  SlidersHorizontal,
} from "lucide-react";

import AppPageLayout from "~/components/AppPageLayout";
import { Button } from "~/components/ui/button";
import { HairlineList, StateView, SurfacePanel } from "~/components/workbench";
import {
  availableHomeEntries,
  type HomeEntry,
  orderedHomeEntries,
} from "~/features/home/entries";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { formatGameTime } from "../engine/format-game-time";
import {
  GAME_CAPABILITY_LABELS,
  GAME_CATEGORY_LABELS,
  GAME_CATEGORY_ORDER,
  gameMetadata,
} from "../engine/game-catalog";
import type { CheckpointSummary } from "../engine/storage/checkpoint-storage";
import { useGamesHistoryStore } from "../engine/storage/history";
import { CheckpointDetailLine } from "../engine/ui/CheckpointDetailLine";
import { GameHistoryList } from "../engine/ui/GameHistory";
import { computeGameStats } from "./game-stats";
import { useGameCheckpoints } from "./use-game-checkpoints";

/** 小游戏工作台大厅：聚合进行中存档、分类游戏库与最近对局回放闭环。 */
export default function GamesHubPage() {
  const { t, i18n } = useLingui();
  const desktop = useDesktopLayout();
  const homeEntryVisibility = useSettingsStore((s) => s.homeEntryVisibility);
  const hiddenHomeCategories = useSettingsStore((s) => s.hiddenHomeCategories);
  const homeEntryOrder = useSettingsStore((s) => s.homeEntryOrder);
  const records = useGamesHistoryStore((s) => s.records);
  const checkpoints = useGameCheckpoints();

  const entries = orderedHomeEntries(
    "games",
    homeEntryOrder.games,
    availableHomeEntries,
  )
    .filter((entry) => homeEntryVisibility[entry.id] !== false)
    .filter(() => !hiddenHomeCategories.includes("games"));

  const visibleIds = new Set<string>(entries.map((entry) => entry.id));
  const entryById = new Map<string, HomeEntry>(
    entries.map((entry) => [entry.id, entry]),
  );
  const checkpointByGame = new Map<string, CheckpointSummary>(
    checkpoints
      .filter((item) => visibleIds.has(item.gameId))
      .map((item) => [item.gameId, item]),
  );
  const resumable = checkpoints.filter((item) => visibleIds.has(item.gameId));
  const recentRecords = records.slice(0, 5);
  const hasCustomOrder = (homeEntryOrder.games?.length ?? 0) > 0;

  const statsByGame = new Map<string, ReturnType<typeof computeGameStats>>();
  for (const entry of entries) {
    const gameRecords = records.filter((record) => record.gameId === entry.id);
    if (gameRecords.length > 0) {
      statsByGame.set(entry.id, computeGameStats(gameRecords));
    }
  }

  const timeFormatter = new Intl.DateTimeFormat(i18n.locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <AppPageLayout
      showHome={false}
      title={<Trans>小游戏</Trans>}
      bottomInset="scroll"
      actions={
        <Button variant="ghost" size={desktop ? "sm" : "icon-sm"} asChild>
          <Link
            to="/games/history"
            aria-label={desktop ? undefined : t`游戏历史`}
            title={desktop ? undefined : t`游戏历史`}
          >
            <History
              data-icon={desktop ? "inline-start" : undefined}
              aria-hidden
            />
            <span className={desktop ? undefined : "sr-only"}>
              <Trans>游戏历史</Trans>
            </span>
            {desktop && records.length > 0 ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                {records.length}
              </span>
            ) : null}
          </Link>
        </Button>
      }
    >
      {entries.length === 0 ? (
        <StateView
          kind="empty"
          icon={<SlidersHorizontal className="size-4" />}
          title={<Trans>当前分类暂无已显示的模块</Trans>}
          description={t`可在功能入口设置中重新开启需要的模块。`}
          action={
            <Button variant="soft" size="sm" asChild>
              <Link to="/settings" search={{ panel: "features" }}>
                <Trans>管理功能入口</Trans>
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {resumable.length > 0 ? (
            <SurfacePanel
              variant="inset"
              title={<Trans>继续上次</Trans>}
              className="p-3.5"
            >
              <HairlineList>
                {resumable.map((item) => {
                  const meta = gameMetadata(item.gameId);
                  const entry = entryById.get(item.gameId);
                  if (!meta || !entry) return null;
                  const Icon = meta.icon;
                  return (
                    <Link
                      key={item.gameId}
                      {...entry.link}
                      className="group hover:bg-accent/55 focus-visible:ring-ring -mx-2 flex min-h-12 min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none"
                    >
                      <span className="bg-accent-soft text-primary flex size-8 shrink-0 items-center justify-center rounded-lg">
                        <Icon aria-hidden className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {meta.title}
                          </span>
                          <span className="bg-success/15 text-success inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium">
                            <span
                              aria-hidden
                              className="bg-success size-1.5 rounded-full"
                            />
                            <Trans>进行中</Trans>
                          </span>
                        </span>
                        <span className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                          <CheckpointDetailLine summary={item} />
                          {item.savedAt ? (
                            <span>· {timeFormatter.format(item.savedAt)}</span>
                          ) : null}
                        </span>
                      </span>
                      <span className="text-primary hidden shrink-0 items-center gap-1 text-xs font-medium md:inline-flex">
                        <Play aria-hidden className="size-3.5" />
                        <Trans>继续</Trans>
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="text-muted-foreground/60 group-hover:text-muted-foreground size-4 shrink-0 transition-[transform,color] duration-150 ease-(--ease-ui-out) motion-reduce:transform-none motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
                      />
                    </Link>
                  );
                })}
              </HairlineList>
            </SurfacePanel>
          ) : null}

          {hasCustomOrder ? (
            <GameEntryGrid
              entries={entries}
              checkpointByGame={checkpointByGame}
              statsByGame={statsByGame}
            />
          ) : (
            <div className="flex flex-col gap-5">
              {GAME_CATEGORY_ORDER.map((category) => {
                const group = entries.filter(
                  (entry) => gameMetadata(entry.id)?.category === category,
                );
                if (group.length === 0) return null;
                return (
                  <section key={category} className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-muted-foreground text-xs font-medium tracking-wide">
                        {GAME_CATEGORY_LABELS[category]}
                      </h2>
                      <span className="text-muted-foreground/75 text-[11px] tabular-nums">
                        {group.length}
                      </span>
                    </div>
                    <GameEntryGrid
                      entries={group}
                      checkpointByGame={checkpointByGame}
                      statsByGame={statsByGame}
                    />
                  </section>
                );
              })}
            </div>
          )}

          {recentRecords.length > 0 ? (
            <SurfacePanel
              title={<Trans>最近对局</Trans>}
              action={
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/games/history">
                    <Trans>查看全部</Trans>
                    <ArrowUpRight data-icon="inline-end" />
                  </Link>
                </Button>
              }
            >
              <SurfacePanel variant="inset" className="px-2 py-1">
                <GameHistoryList
                  records={recentRecords}
                  showGameIcon
                  replayFrom="/?category=games"
                />
              </SurfacePanel>
            </SurfacePanel>
          ) : null}
        </div>
      )}
    </AppPageLayout>
  );
}

function GameEntryGrid({
  entries,
  checkpointByGame,
  statsByGame,
}: {
  entries: HomeEntry[];
  checkpointByGame: Map<string, CheckpointSummary>;
  statsByGame: Map<string, ReturnType<typeof computeGameStats>>;
}) {
  return (
    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => {
        const meta = gameMetadata(entry.id);
        const Icon = meta?.icon ?? entry.icon;
        const hasCheckpoint = checkpointByGame.has(entry.id);
        const stats = statsByGame.get(entry.id);
        const totalMatches = stats?.total ?? 0;
        const winRate = stats?.winRate ?? null;
        const bestTime =
          stats?.bestElapsedMs != null
            ? formatGameTime(stats.bestElapsedMs)
            : null;
        return (
          <Link
            key={entry.id}
            {...entry.link}
            className="group border-border/80 bg-card/70 hover:border-border hover:bg-accent/55 focus-visible:ring-ring flex min-w-0 flex-col gap-2.5 rounded-xl border p-3.5 transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="bg-muted/65 text-muted-foreground group-hover:bg-accent-soft group-hover:text-primary flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors motion-reduce:transition-none">
                <Icon aria-hidden className="size-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">
                    {meta?.title ?? entry.title}
                  </span>
                  {hasCheckpoint ? (
                    <span className="text-success inline-flex shrink-0 items-center gap-1 text-[11px] font-medium">
                      <span
                        aria-hidden
                        className="bg-success size-1.5 rounded-full"
                      />
                      <Trans>进行中</Trans>
                    </span>
                  ) : null}
                </span>
                {meta?.tagline ? (
                  <span className="app-description mt-0.5 block truncate">
                    {meta.tagline}
                  </span>
                ) : null}
              </span>
              <ChevronRight
                aria-hidden
                className="text-muted-foreground/50 group-hover:text-muted-foreground mt-0.5 size-4 shrink-0 transition-[opacity,transform,color] duration-150 ease-(--ease-ui-out) motion-reduce:transform-none motion-reduce:transition-none md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100 pointer-coarse:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
              />
            </div>

            <div className="border-border/55 flex min-w-0 items-center justify-between gap-2 border-t pt-2 text-[11px]">
              <span className="text-muted-foreground/85 flex min-w-0 flex-wrap items-center gap-1.5 truncate">
                {meta?.capabilities.map((cap, index) => (
                  <span key={cap} className="inline-flex items-center gap-1.5">
                    {index > 0 ? (
                      <span aria-hidden className="text-muted-foreground/45">
                        ·
                      </span>
                    ) : null}
                    {GAME_CAPABILITY_LABELS[cap]}
                  </span>
                ))}
              </span>
              {stats ? (
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {meta?.category === "puzzle" && bestTime !== null ? (
                    <Trans>最佳 {bestTime}</Trans>
                  ) : winRate !== null ? (
                    <Trans>
                      {totalMatches} 局 · 胜率 {winRate}%
                    </Trans>
                  ) : (
                    <Plural value={totalMatches} other="# 局" />
                  )}
                </span>
              ) : null}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
