import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowLeft, History, Play, Trophy } from "lucide-react";
import { useState } from "react";

import AppPageContent from "~/components/AppPageContent";
import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { StateView, SurfacePanel } from "~/components/workbench";
import { BackLink } from "~/features/navigation/BackLink";

import { formatGameTime } from "../engine/format-game-time";
import { GAME_CATALOG, gameMetadata } from "../engine/game-catalog";
import { GameHistoryClearButton, GameHistoryList } from "../engine/GameHistory";
import {
  type GameHistoryRecord,
  useGamesHistoryStore,
} from "../engine/history";
import { computeGameStats } from "../hub/game-stats";

export default function GameHistoryPage({
  gameId,
  onFilter,
}: {
  gameId?: string;
  onFilter(gameId?: string): void;
}) {
  const { t } = useLingui();
  const [origin] = useState(gameId);
  const records = useGamesHistoryStore((state) => state.records);
  const filtered = gameId
    ? records.filter((record) => record.gameId === gameId)
    : records;
  const countsByGame = new Map<string, number>();
  for (const record of records) {
    countsByGame.set(record.gameId, (countsByGame.get(record.gameId) ?? 0) + 1);
  }
  const unknown = [
    ...new Set([
      ...records.map((record) => record.gameId),
      ...(gameId ? [gameId] : []),
    ]),
  ].filter((id) => !gameMetadata(id));
  const originGame = GAME_CATALOG.find((game) => game.id === origin);
  const selectedMeta = gameId ? gameMetadata(gameId) : undefined;
  const stats = computeGameStats(filtered);
  const winsCount = stats.wins;
  const replayFrom = gameId
    ? `/games/history?game=${encodeURIComponent(gameId)}`
    : "/games/history";

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>游戏历史</Trans>}
        showHome={false}
        showActivity={false}
        leading={
          <Button variant="ghost" size="icon-sm" asChild>
            <BackLink
              to={originGame ? `/games/${originGame.id}` : "/"}
              search={originGame ? {} : { category: "games" }}
              aria-label={t`返回`}
            >
              <ArrowLeft />
            </BackLink>
          </Button>
        }
        trailing={
          filtered.length ? (
            <GameHistoryClearButton gameId={gameId} />
          ) : undefined
        }
      />
      <AppPageContent bottomInset="scroll">
        <div className="flex min-w-0 flex-col gap-4">
          {/* 快捷游戏筛选胶囊条：一步直达切换，无需反复展开下拉框 */}
          <div
            role="tablist"
            aria-label={t`按游戏筛选`}
            className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible md:pb-0"
          >
            <FilterChip
              active={!gameId}
              count={records.length}
              onClick={() => onFilter(undefined)}
            >
              <Trans>全部游戏</Trans>
            </FilterChip>
            {GAME_CATALOG.map((game) => {
              const Icon = game.icon;
              const count = countsByGame.get(game.id) ?? 0;
              return (
                <FilterChip
                  key={game.id}
                  active={gameId === game.id}
                  count={count}
                  muted={count === 0 && gameId !== game.id}
                  onClick={() => onFilter(game.id)}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  <span>{game.title}</span>
                </FilterChip>
              );
            })}
            {unknown.map((id) => (
              <FilterChip
                key={id}
                active={gameId === id}
                count={countsByGame.get(id) ?? 0}
                onClick={() => onFilter(id)}
              >
                <span>
                  <Trans>其他游戏</Trans> · {id}
                </span>
              </FilterChip>
            ))}
          </div>

          {filtered.length > 0 ? (
            <>
              {/* 顶部紧凑统计摘要带 */}
              <div className="grid grid-cols-3 gap-2">
                <StatTile
                  label={<Trans>对局数</Trans>}
                  value={String(stats.total)}
                />
                {selectedMeta?.category === "puzzle" ? (
                  <StatTile
                    icon={
                      <Trophy aria-hidden className="text-success size-3.5" />
                    }
                    label={<Trans>最佳用时</Trans>}
                    value={
                      stats.bestElapsedMs !== null
                        ? formatGameTime(stats.bestElapsedMs)
                        : "—"
                    }
                    mono
                  />
                ) : (
                  <StatTile
                    icon={
                      <Trophy aria-hidden className="text-success size-3.5" />
                    }
                    label={<Trans>胜率</Trans>}
                    value={stats.winRate !== null ? `${stats.winRate}%` : "—"}
                    sub={stats.decided > 0 ? t`${winsCount} 胜` : undefined}
                  />
                )}
                <StatTile
                  icon={<Play aria-hidden className="text-primary size-3.5" />}
                  label={<Trans>可回放</Trans>}
                  value={String(stats.replayable)}
                />
              </div>

              <section className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                  <h2 className="text-muted-foreground text-xs font-medium tabular-nums">
                    <Plural value={filtered.length} other="# 条对局记录" />
                  </h2>
                  <p className="app-description">
                    <Trans>每个游戏保留最近 50 条</Trans>
                  </p>
                </div>
                <SurfacePanel variant="inset" className="px-2 py-1">
                  <HistoryResults
                    key={gameId ?? "all"}
                    records={filtered}
                    showGameIcon={!gameId}
                    replayFrom={replayFrom}
                  />
                </SurfacePanel>
              </section>
            </>
          ) : (
            <StateView
              kind="empty"
              icon={<History className="size-4" />}
              title={
                records.length ? (
                  <Trans>暂无此游戏记录</Trans>
                ) : (
                  <Trans>暂无记录</Trans>
                )
              }
              action={
                gameId ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => onFilter(undefined)}
                  >
                    <Trans>查看全部游戏</Trans>
                  </Button>
                ) : (
                  <Button variant="soft" size="sm" asChild>
                    <BackLink to="/" search={{ category: "games" }}>
                      <Trans>选择游戏</Trans>
                    </BackLink>
                  </Button>
                )
              }
            />
          )}
        </div>
      </AppPageContent>
    </main>
  );
}

function FilterChip({
  active,
  count,
  muted = false,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  muted?: boolean;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "focus-visible:ring-ring inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
        active
          ? "border-primary/35 bg-accent-soft text-primary font-medium"
          : muted
            ? "border-border/60 bg-muted/25 text-muted-foreground/65 hover:text-foreground"
            : "border-border/80 bg-muted/35 text-muted-foreground hover:border-border hover:text-foreground",
      )}
    >
      {children}
      {count > 0 ? (
        <span
          className={cn(
            "text-[11px] tabular-nums",
            active ? "text-primary/80" : "text-muted-foreground/75",
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

function StatTile({
  icon,
  label,
  value,
  sub,
  mono = false,
}: {
  icon?: React.ReactNode;
  label: React.ReactNode;
  value: string;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="border-border/80 bg-card/70 flex min-w-0 flex-col gap-1 rounded-xl border px-3 py-2.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "text-sm font-semibold tabular-nums md:text-base",
            mono && "font-mono",
          )}
        >
          {value}
        </span>
        {sub ? (
          <span className="text-muted-foreground hidden text-xs tabular-nums sm:inline">
            {sub}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function HistoryResults({
  records,
  showGameIcon,
  replayFrom,
}: {
  records: GameHistoryRecord[];
  showGameIcon: boolean;
  replayFrom: string;
}) {
  const [limit, setLimit] = useState(20);
  return (
    <>
      <GameHistoryList
        records={records.slice(0, limit)}
        showGameIcon={showGameIcon}
        replayFrom={replayFrom}
      />
      <ScrollLoadTrigger
        enabled={limit < records.length}
        cursor={limit}
        onLoadMore={() => setLimit((value) => value + 20)}
      />
    </>
  );
}
