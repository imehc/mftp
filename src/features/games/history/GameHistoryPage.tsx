import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { ArrowLeft, History } from "lucide-react";
import { useId, useState } from "react";

import AppPageContent from "~/components/AppPageContent";
import ScrollLoadTrigger from "~/components/ScrollLoadTrigger";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Field, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { BackLink } from "~/features/navigation/BackLink";

import { GAME_CATALOG, gameMetadata } from "../engine/game-catalog";
import { GameHistoryClearButton, GameHistoryList } from "../engine/GameHistory";
import {
  type GameHistoryRecord,
  useGamesHistoryStore,
} from "../engine/history";

export default function GameHistoryPage({
  gameId,
  onFilter,
}: {
  gameId?: string;
  onFilter(gameId?: string): void;
}) {
  const { t } = useLingui();
  const id = useId();
  const [origin] = useState(gameId);
  const records = useGamesHistoryStore((state) => state.records);
  const filtered = gameId
    ? records.filter((record) => record.gameId === gameId)
    : records;
  const unknown = [
    ...new Set([
      ...records.map((record) => record.gameId),
      ...(gameId ? [gameId] : []),
    ]),
  ].filter((id) => !gameMetadata(id));
  const originGame = GAME_CATALOG.find((game) => game.id === origin);
  return (
    <main className="ui-density-adaptive bg-background flex h-full min-h-0 flex-col overflow-hidden">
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
      />
      <AppPageContent bottomInset="scroll">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field className="w-full sm:w-56">
              <FieldLabel htmlFor={id}>
                <Trans>游戏</Trans>
              </FieldLabel>
              <Select
                value={gameId ?? "all"}
                onValueChange={(value) =>
                  onFilter(value === "all" ? undefined : value)
                }
              >
                <SelectTrigger id={id} className="w-full" wrapValue>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    <Trans>全部游戏</Trans>
                  </SelectItem>
                  {GAME_CATALOG.map((game) => (
                    <SelectItem key={game.id} value={game.id}>
                      {game.title}
                    </SelectItem>
                  ))}
                  {unknown.map((id) => (
                    <SelectItem key={id} value={id}>
                      <Trans>其他游戏</Trans> · {id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {filtered.length ? (
              <GameHistoryClearButton gameId={gameId} />
            ) : null}
          </div>
          {filtered.length ? (
            <section className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  <Plural value={filtered.length} other="# 条对局记录" />
                </h2>
                <p className="app-description">
                  <Trans>每个游戏保留最近 50 条</Trans>
                </p>
              </div>
              <HistoryResults key={gameId ?? "all"} records={filtered} />
            </section>
          ) : (
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <History />
                </EmptyMedia>
                <EmptyTitle>
                  {records.length ? (
                    <Trans>暂无此游戏记录</Trans>
                  ) : (
                    <Trans>暂无记录</Trans>
                  )}
                </EmptyTitle>
              </EmptyHeader>
              {gameId ? (
                <Button variant="outline" onClick={() => onFilter(undefined)}>
                  <Trans>查看全部游戏</Trans>
                </Button>
              ) : (
                <Button asChild>
                  <BackLink to="/" search={{ category: "games" }}>
                    <Trans>选择游戏</Trans>
                  </BackLink>
                </Button>
              )}
            </Empty>
          )}
        </div>
      </AppPageContent>
    </main>
  );
}

function HistoryResults({ records }: { records: GameHistoryRecord[] }) {
  const [limit, setLimit] = useState(20);
  return (
    <>
      <GameHistoryList records={records.slice(0, limit)} />
      <ScrollLoadTrigger
        enabled={limit < records.length}
        cursor={limit}
        onLoadMore={() => setLimit((value) => value + 20)}
      />
    </>
  );
}
