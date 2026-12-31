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
import { SearchInput } from "~/components/workbench";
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

/**
 * 待办筛选带：
 * - 桌面端（md+）：搜索框 + 优先级下拉 + 分类下拉 + 清除按钮同排直展；
 * - 移动端（< md）：参考日志筛选范式，保留全宽搜索框并将多维下拉收纳为单个筛选按钮与底部弹层。
 */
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
  const [filterOpen, setFilterOpen] = useState(false);

  const hasSheetFilters =
    priority !== ALL_TODO_PRIORITIES || category !== ALL_TODO_CATEGORIES;

  const prioritySelect = (compact: boolean) => (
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

  const categorySelect = (compact: boolean) => (
    <Select value={category} onValueChange={onCategoryChange}>
      <SelectTrigger
        size={compact && !liquid ? "sm" : "default"}
        className={
          compact && liquid
            ? "max-w-44 min-w-0 *:data-[slot=select-value]:truncate"
            : compact
              ? "h-8 w-fit max-w-44 min-w-28 shrink-0 text-xs"
              : "w-full min-w-0"
        }
        aria-label={t`分类`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={ALL_TODO_CATEGORIES}>
            <Trans>全部分类</Trans>
          </SelectItem>
          {categories.map((item) => (
            <SelectItem
              key={item}
              value={item}
              className={liquid ? "wrap-anywhere" : undefined}
            >
              {item}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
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
        className={liquid ? "min-w-0 flex-1" : "min-w-36 flex-1 lg:max-w-52"}
      >
        <SearchInput
          materialVariant={liquid ? "field" : "control"}
          value={query}
          onValueChange={onQueryChange}
          placeholder={t`搜索待办`}
          aria-label={t`搜索待办`}
        />
      </div>

      {desktop ? (
        <>
          {prioritySelect(true)}
          {categorySelect(true)}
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
        </>
      ) : (
        <>
          <Button
            type="button"
            variant={hasSheetFilters ? "soft" : "outline"}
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
                <FieldGroup density="compact">
                  <Field>
                    <FieldLabel>
                      <Trans>优先级</Trans>
                    </FieldLabel>
                    {prioritySelect(false)}
                  </Field>
                  <Field>
                    <FieldLabel>
                      <Trans>分类</Trans>
                    </FieldLabel>
                    {categorySelect(false)}
                  </Field>
                </FieldGroup>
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
