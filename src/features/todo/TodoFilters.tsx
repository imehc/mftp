import { Trans, useLingui } from "@lingui/react/macro";
import { ListFilter, X } from "lucide-react";
import { useState } from "react";

import type { TodoPriority } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { FilterPopover, SearchInput } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import {
  ALL_TODO_CATEGORIES,
  ALL_TODO_PRIORITIES,
  type TodoPriorityFilter,
} from "./todo-utils";

export interface TodoFiltersProps {
  liquid: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  priority: TodoPriorityFilter;
  onPriorityChange: (value: TodoPriorityFilter) => void;
  priorities: readonly TodoPriority[];
  category: string;
  onCategoryChange: (value: string) => void;
  categories: readonly string[];
  hasFilters: boolean;
  onClearFilters: () => void;
}

export default function TodoFilters({
  liquid,
  query,
  onQueryChange,
  priority,
  onPriorityChange,
  priorities,
  category,
  onCategoryChange,
  categories,
  hasFilters,
  onClearFilters,
}: TodoFiltersProps) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const inPanel = useLiquidPageActive() && desktop;
  const compact = desktop && !inPanel;
  const [filterOpen, setFilterOpen] = useState(false);

  const count =
    Number(priority !== ALL_TODO_PRIORITIES) +
    Number(category !== ALL_TODO_CATEGORIES);

  const prioritySelect = (
    <Select
      value={priority}
      onValueChange={(value) => onPriorityChange(value as TodoPriorityFilter)}
    >
      <SelectTrigger
        size={compact && !liquid ? "sm" : "default"}
        className={
          compact && liquid
            ? "min-w-0 *:data-[slot=select-value]:truncate"
            : compact
              ? "h-8 w-fit min-w-28 shrink-0 text-xs"
              : "w-full min-w-0"
        }
        aria-label={t({
          message: "优先级",
          comment: "按优先级筛选待办列表",
        })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={ALL_TODO_PRIORITIES}>
            <Trans>全部优先级</Trans>
          </SelectItem>
          {priorities.map((item) => (
            <SelectItem key={item} value={item}>
              {item === "high" ? (
                <Trans>高</Trans>
              ) : item === "medium" ? (
                <Trans>中</Trans>
              ) : (
                <Trans>低</Trans>
              )}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );

  const categorySelect = (
    <Select value={category} onValueChange={onCategoryChange}>
      <SelectTrigger
        size={compact && !liquid ? "sm" : "default"}
        className={
          compact && liquid
            ? "max-w-44 min-w-0 *:data-[slot=select-value]:truncate"
            : compact
              ? "h-8 w-fit max-w-44 min-w-28 shrink-0 text-xs"
              : inPanel
                ? "w-full min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate"
                : "w-full min-w-0"
        }
        aria-label={t`分类`}
        title={
          inPanel && category !== ALL_TODO_CATEGORIES ? category : undefined
        }
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className={inPanel ? "max-w-xs" : undefined}>
        <SelectGroup>
          <SelectItem value={ALL_TODO_CATEGORIES}>
            <Trans>全部分类</Trans>
          </SelectItem>
          {categories.map((item) => (
            <SelectItem
              key={item}
              value={item}
              className={
                inPanel
                  ? "wrap-anywhere *:last:mr-5"
                  : liquid
                    ? "wrap-anywhere"
                    : undefined
              }
            >
              {item}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );

  const fields = (
    <>
      <Field data-glass-item={inPanel ? "" : undefined}>
        <FieldLabel>
          <Trans>优先级</Trans>
        </FieldLabel>
        {prioritySelect}
      </Field>
      <Field data-glass-item={inPanel ? "" : undefined}>
        <FieldLabel>
          <Trans>分类</Trans>
        </FieldLabel>
        {categorySelect}
      </Field>
    </>
  );

  return (
    <div
      className={
        liquid
          ? "todo-filters flex min-w-0 items-center gap-2"
          : "flex min-w-0 flex-1 flex-wrap items-center gap-1.5 lg:flex-nowrap lg:justify-end lg:py-1.5"
      }
    >
      <div
        className={
          liquid ? "todo-search min-w-0 flex-1" : "min-w-36 flex-1 lg:max-w-52"
        }
      >
        <SearchInput
          materialVariant={liquid ? "field" : "control"}
          value={query}
          onValueChange={onQueryChange}
          placeholder={t`搜索待办`}
          aria-label={t`搜索待办`}
        />
      </div>

      {inPanel ? (
        <FilterPopover
          label={t`筛选`}
          count={count}
          canClear={hasFilters}
          onClear={onClearFilters}
        >
          {fields}
        </FilterPopover>
      ) : desktop ? (
        <div className="contents">
          {prioritySelect}
          {categorySelect}
          {hasFilters ? (
            <Button
              variant={liquid ? "outline" : "ghost"}
              size={liquid ? "icon" : "icon-sm"}
              aria-label={t`清除筛选`}
              title={t`清除筛选`}
              onClick={onClearFilters}
            >
              <X />
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <Button
            type="button"
            variant={count ? "soft" : "outline"}
            size={liquid ? "icon" : "icon-sm"}
            aria-label={t`筛选`}
            title={t`筛选`}
            onClick={() => setFilterOpen(true)}
          >
            <ListFilter />
          </Button>
          <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
            <DialogLayoutContent
              placement="responsive-sheet"
              className="md:max-w-sm"
              showCloseButton={false}
              aria-describedby={undefined}
            >
              <DialogLayoutHeader showCloseButton>
                <DialogTitle>
                  <Trans>筛选</Trans>
                </DialogTitle>
              </DialogLayoutHeader>
              <DialogLayoutBody>
                <FieldGroup density="compact">{fields}</FieldGroup>
                {hasFilters ? (
                  <div className="mt-4 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onClearFilters();
                        setFilterOpen(false);
                      }}
                    >
                      <X data-icon="inline-start" />
                      <Trans>清除筛选</Trans>
                    </Button>
                  </div>
                ) : null}
              </DialogLayoutBody>
            </DialogLayoutContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
