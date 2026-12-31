import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ListFilter } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import type { PoetryCollectionStatus } from "~/types";

import { usePoetryStore } from "../store/poetry-store";

/** 直接读写目录使用的合集，多选时保持菜单打开。 */
export default function CollectionFilter({
  collections,
}: {
  collections: PoetryCollectionStatus[];
}) {
  const { t } = useLingui();
  const active = usePoetryStore((s) => s.activeCollectionIds);
  const toggle = usePoetryStore((s) => s.toggleCollection);
  const clear = usePoetryStore((s) => s.clearCollectionFilter);
  if (collections.length < 2 && !active.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={active.length ? "soft" : "outline"}
          size={active.length ? "sm" : "icon-sm"}
          aria-label={t`筛选合集`}
          title={t`筛选合集`}
        >
          <ListFilter aria-hidden />
          {active.length ? (
            <span className="tabular-nums">{active.length}</span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem onSelect={clear} disabled={!active.length}>
          <Trans>清除筛选</Trans>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {collections.map((item) => (
          <DropdownMenuCheckboxItem
            key={item.id}
            checked={active.includes(item.id)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => toggle(item.id)}
          >
            {item.name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 标准、磨砂和移动端保留可横向滚动的合集栏。 */
export function CollectionShelf({
  collections: installedCollections,
}: {
  collections: PoetryCollectionStatus[];
}) {
  const activeCollectionIds = usePoetryStore((s) => s.activeCollectionIds);
  const toggleCollection = usePoetryStore((s) => s.toggleCollection);
  const clearCollectionFilter = usePoetryStore((s) => s.clearCollectionFilter);
  return installedCollections.length > 1 ? (
    <div className="border-border/75 flex shrink-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto border-b px-3 py-1.5">
      <button
        type="button"
        onClick={() => clearCollectionFilter()}
        className={cn(
          "min-h-9 shrink-0 cursor-pointer rounded-md px-3 py-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:px-2 md:py-0.5",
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
              "min-h-9 max-w-36 shrink-0 cursor-pointer truncate rounded-md px-3 py-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:max-w-32 md:px-2 md:py-0.5",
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
}
