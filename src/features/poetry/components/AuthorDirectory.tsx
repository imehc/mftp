import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { UserRound } from "lucide-react";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { Button } from "~/components/ui/button";
import {
  InlineErrorBanner,
  SearchInput,
  StateView,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";
import type { AuthorSummary, PoetryCollectionStatus } from "~/types";

import { usePoetryLiquid } from "../poetry-material";
import { authorsQuery } from "../queries";
import CollectionFilter from "./CollectionFilter";

interface AuthorDirectoryProps {
  collections: PoetryCollectionStatus[];
  collectionIds: string[];
  keyword: string;
  selectedAuthor: string | null;
  onKeywordChange: (value: string) => void;
  onSelectAuthor: (author: AuthorSummary) => void;
}

/** 诗人名录：基于后端 authors 索引按篇数排序，点击即刻筛选该诗人全部作品。 */
export default function AuthorDirectory({
  collections,
  collectionIds,
  keyword,
  selectedAuthor,
  onKeywordChange,
  onSelectAuthor,
}: AuthorDirectoryProps) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const query = useQuery(authorsQuery(collectionIds, keyword));
  const authors = query.data ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        data-directory-bar={liquid ? "" : undefined}
        data-search-toolbar={liquid ? "" : undefined}
        data-liquid-toolbar=""
        className={
          liquid
            ? "poetry-search flex items-center"
            : "border-border/80 shrink-0 border-b px-3 py-2"
        }
      >
        <SearchInput
          materialVariant={liquid ? "field" : "control"}
          className={
            liquid ? "max-w-(--liquid-search-max-width) flex-1" : undefined
          }
          value={keyword}
          onValueChange={onKeywordChange}
          placeholder={liquid ? t`搜索` : t`搜索作者`}
          aria-label={t`搜索作者`}
        />
        {liquid && <CollectionFilter collections={collections} />}
      </div>

      {query.error ? (
        <div className="p-3">
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={() => void query.refetch({ cancelRefetch: false })}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(query.error.payload, t)}
          </InlineErrorBanner>
        </div>
      ) : query.isPending ? (
        <StateView
          kind="loading"
          className="flex-1"
          title={<Trans>加载中…</Trans>}
        />
      ) : authors.length === 0 ? (
        <StateView
          kind="empty"
          className="flex-1"
          icon={<UserRound className="size-4" />}
          title={<Trans>没有找到作者</Trans>}
          action={
            keyword.trim() ? (
              <Button
                variant="soft"
                size="sm"
                onClick={() => onKeywordChange("")}
              >
                <Trans>清除搜索</Trans>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          role="list"
          aria-label={t`作者`}
          className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
        >
          {authors.map((author) => {
            const active = selectedAuthor === author.name;
            const count = author.poemCount;
            return (
              <div key={`${author.dynasty}-${author.name}`} role="listitem">
                <button
                  type="button"
                  onClick={() => onSelectAuthor(author)}
                  data-selection-source={liquid ? "" : undefined}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "border-border/55 focus-visible:ring-ring relative flex w-full min-w-0 cursor-pointer flex-col gap-1 border-b px-3.5 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset",
                    liquid
                      ? ["isolate border-0", !active && "hover:bg-surface/25"]
                      : active
                        ? "bg-accent/70"
                        : "hover:bg-accent/45",
                  )}
                >
                  {liquid && active ? (
                    <MaterialLayer variant="selection" />
                  ) : active ? (
                    <span
                      aria-hidden
                      className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
                    />
                  ) : null}
                  <div className="flex w-full min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {author.dynasty ? (
                        <span className="border-primary/25 bg-primary/6 text-primary/90 shrink-0 rounded border px-1 py-0 text-[10px] leading-4 font-medium">
                          {author.dynasty}
                        </span>
                      ) : null}
                      <span className="min-w-0 truncate text-sm font-medium">
                        {author.name}
                      </span>
                    </div>
                    <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                      <Plural value={count} one="# 篇" other="# 篇" />
                    </span>
                  </div>
                  {author.desc ? (
                    <p className="text-muted-foreground/85 line-clamp-1 text-xs leading-relaxed">
                      {author.desc}
                    </p>
                  ) : null}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
