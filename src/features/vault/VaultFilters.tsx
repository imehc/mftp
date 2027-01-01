import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowLeft, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { SearchInput } from "~/components/workbench";
import ActivityEntry from "~/features/activity/ActivityEntry";
import { BackLink } from "~/features/navigation/BackLink";

import type { VaultController } from "./use-vault";
import { ALL_CATEGORIES } from "./vault-utils";

/** 搜索始终留在同一个节点，液态桌面把列表工具栏扩展到工作区首行。 */
export default function VaultFilters({
  controller: c,
  liquid,
  desktop,
  action,
}: {
  controller: VaultController;
  liquid: boolean;
  desktop: boolean;
  action: ReactNode;
}) {
  const { t } = useLingui();

  function changeCategory(category: string) {
    c.setCategory(category);
    c.setSorting(false);
  }

  return (
    <div
      data-vault-toolbar={liquid ? "" : undefined}
      data-window-toolbar={liquid ? "" : undefined}
      data-search-toolbar={liquid ? "" : undefined}
      data-liquid-toolbar=""
      data-tauri-drag-region={liquid ? "deep" : undefined}
      className={
        liquid
          ? "absolute inset-x-0 top-0 z-10 flex flex-wrap items-center px-(--liquid-page-gutter)"
          : "border-border/70 flex shrink-0 flex-col gap-2 border-b p-2.5"
      }
    >
      {liquid && !desktop ? (
        <Button asChild variant="outline" size="icon">
          <BackLink to="/" aria-label={t`返回首页`} title={t`返回首页`}>
            <ArrowLeft />
          </BackLink>
        </Button>
      ) : null}
      <div className={liquid ? "contents" : "flex items-center gap-1.5"}>
        <div
          className={liquid ? "min-w-36 flex-1 md:max-w-80" : "min-w-0 flex-1"}
        >
          <SearchInput
            materialVariant={liquid ? "field" : "control"}
            value={c.search}
            onValueChange={(value) => {
              c.setSearch(value);
              c.setSorting(false);
            }}
            placeholder={t`搜索标题、账号、网址`}
            aria-label={t`搜索`}
          />
        </div>
        {liquid &&
        (c.categories.length > 0 || c.category !== ALL_CATEGORIES) ? (
          <Select value={c.category} onValueChange={changeCategory}>
            <SelectTrigger
              className="max-w-44 min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"
              aria-label={t`分类`}
            >
              <SelectValue>
                {c.category === ALL_CATEGORIES ? (
                  <Trans>全部分类</Trans>
                ) : (
                  c.category
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start" className="max-w-xs">
              <SelectGroup>
                <SelectItem value={ALL_CATEGORIES}>
                  <Trans>全部分类</Trans>
                </SelectItem>
                {c.categories.map((category) => (
                  <SelectItem
                    key={category}
                    value={category}
                    className="wrap-anywhere"
                  >
                    {category}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : null}
        <Button
          variant={c.sorting ? "soft" : liquid ? "outline" : "ghost"}
          size={liquid ? "icon" : "icon-sm"}
          disabled={c.busy || c.loading || c.entries.length < 2}
          aria-label={t`调整顺序`}
          aria-pressed={liquid ? c.sorting : undefined}
          title={t`调整顺序`}
          onClick={() => {
            if (!c.sorting) {
              c.setSearch("");
              c.setCategory(ALL_CATEGORIES);
            }
            c.setSorting(!c.sorting);
          }}
        >
          <ArrowUpDown />
        </Button>
      </div>
      {liquid ? (
        <>
          {action}
          {!desktop ? <ActivityEntry variant="header" /> : null}
        </>
      ) : c.categories.length > 0 ? (
        <div className="flex [scrollbar-width:none] gap-1 overflow-x-auto pb-0.5">
          {[ALL_CATEGORIES, ...c.categories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => changeCategory(cat)}
              className={cn(
                "min-h-9 shrink-0 cursor-pointer rounded-md px-3 py-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:px-2 md:py-0.5",
                c.category === cat
                  ? "bg-accent-soft text-primary font-medium"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {cat === ALL_CATEGORIES ? <Trans>全部</Trans> : cat}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
