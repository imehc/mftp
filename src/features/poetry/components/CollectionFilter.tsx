import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";

import { Checkbox } from "~/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Field, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { FilterPopover } from "~/components/workbench";
import type { PoetryCollectionStatus, PoetrySearchScope } from "~/types";

import { usePoetryStore } from "../store/poetry-store";

const SCOPES: Array<{
  value: PoetrySearchScope;
  label: React.ReactNode;
}> = [
  {
    value: "all",
    label: <Trans>全部</Trans>,
  },
  {
    value: "title",
    label: <Trans>标题</Trans>,
  },
  {
    value: "author",
    label: <Trans>作者</Trans>,
  },
  {
    value: "body",
    label: <Trans>正文</Trans>,
  },
];

export function SearchScopeMenu() {
  const { t } = useLingui();
  const scope = usePoetryStore((s) => s.searchScope);
  const onScopeChange = usePoetryStore((s) => s.setSearchScope);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t`搜索范围`}
          className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring ui-touch:h-8 ui-touch:px-2 inline-flex h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1.5 text-xs font-medium transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2"
        >
          <span>{SCOPES.find((item) => item.value === scope)?.label}</span>
          <ChevronDown aria-hidden className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={scope}
          onValueChange={(value) => onScopeChange(value as PoetrySearchScope)}
        >
          {SCOPES.map((item) => (
            <DropdownMenuRadioItem key={item.value} value={item.value}>
              {item.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 作品和作者共用合集条件，只有作品检索支持切换文本范围。 */
export default function CollectionFilter({
  collections,
  withScope = false,
}: {
  collections: PoetryCollectionStatus[];
  withScope?: boolean;
}) {
  const { t } = useLingui();
  const active = usePoetryStore((s) => s.activeCollectionIds);
  const toggle = usePoetryStore((s) => s.toggleCollection);
  const clear = usePoetryStore((s) => s.clearCollectionFilter);
  const scope = usePoetryStore((s) => s.searchScope);
  const setScope = usePoetryStore((s) => s.setSearchScope);
  const showCollections = collections.length > 1 || active.length > 0;
  if (!withScope && !showCollections) return null;

  return (
    <FilterPopover
      className="w-62"
      label={withScope ? t`筛选` : t`筛选合集`}
      count={active.length + Number(withScope && scope !== "all")}
      onClear={() => {
        clear();
        if (withScope) setScope("all");
      }}
    >
      {withScope && (
        <Field data-glass-item="">
          <FieldLabel>
            <Trans>搜索范围</Trans>
          </FieldLabel>
          <Select
            value={scope}
            onValueChange={(value) => setScope(value as PoetrySearchScope)}
          >
            <SelectTrigger className="w-full" aria-label={t`搜索范围`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {SCOPES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      {showCollections && (
        <fieldset data-glass-item="" className="min-w-0">
          <legend className="mb-1.5 font-medium">
            <Trans>筛选合集</Trans>
          </legend>
          {collections.map((item) => (
            <label
              key={item.id}
              className="flex min-h-(--liquid-option-height) cursor-pointer items-center gap-2 py-1 wrap-anywhere"
            >
              <Checkbox
                aria-label={item.name}
                checked={active.includes(item.id)}
                onCheckedChange={() => toggle(item.id)}
              />
              {item.name}
            </label>
          ))}
        </fieldset>
      )}
    </FilterPopover>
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
