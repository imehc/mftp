import { Trans, useLingui } from "@lingui/react/macro";
import { ListFilter, X } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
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
import { useSettingsStore } from "~/store/settings";

export interface LogFilterController {
  source: string;
  setSource: (value: string) => void;
  result: string;
  setResult: (value: string) => void;
  range: string;
  setRange: (value: string) => void;
  query: string;
  setQuery: (value: string) => void;
  sourceLabels: Record<string, string>;
  resultLabels: Record<string, string>;
  busy: boolean;
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  disabled,
  compact = false,
  wrapValue = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Record<string, string>;
  disabled: boolean;
  compact?: boolean;
  wrapValue?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        size={compact ? "sm" : "default"}
        wrapValue={wrapValue}
        aria-label={label}
        className={
          compact
            ? "h-8 w-fit max-w-44 min-w-28 shrink-0 text-xs"
            : "w-full min-w-0"
        }
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {Object.entries(options).map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** 桌面液态面板和窄窗抽屉共用字段，其他宽屏布局保留行内筛选。 */
export default function LogFilters({
  controller: c,
}: {
  controller: LogFilterController;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const wide = useDesktopLayout();
  const inPanel = useLiquidPageActive() && wide;
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const searchHint = t`搜索操作、对象或摘要…`;

  function clearFilters() {
    c.setQuery("");
    c.setSource("all");
    c.setResult("all");
    c.setRange("all");
  }

  const filters: Array<{
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: Record<string, string>;
  }> = [
    {
      label: t`来源`,
      value: c.source,
      onChange: c.setSource,
      options: { all: t`全部来源`, ...c.sourceLabels },
    },
    {
      label: t`结果`,
      value: c.result,
      onChange: c.setResult,
      options: { all: t`全部结果`, ...c.resultLabels },
    },
    {
      label: t`时间`,
      value: c.range,
      onChange: c.setRange,
      options: { all: t`全部时间`, "7d": t`近 7 天` },
    },
  ];
  const count = filters.filter(({ value }) => value !== "all").length;
  const hasFilters = c.query.trim().length > 0 || count > 0;
  const fields = filters.map((filter) => (
    <Field key={filter.label} data-glass-item={inPanel ? "" : undefined}>
      <FieldLabel>{filter.label}</FieldLabel>
      <FilterSelect {...filter} disabled={c.busy} wrapValue={inPanel} />
    </Field>
  ));

  return (
    <Dialog open={open && !wide} onOpenChange={setOpen}>
      <div
        data-activity-log-filters=""
        data-search-toolbar=""
        data-liquid-toolbar=""
        data-activity-scroll-fixed={inPanel ? undefined : ""}
        className="border-border/70 bg-canvas/40 flex shrink-0 flex-wrap items-center gap-1.5 border-b px-3 py-2 md:px-4"
      >
        <div data-activity-search="" className="min-w-40 flex-1">
          <SearchInput
            aria-label={t`搜索日志`}
            placeholder={liquid && !inPanel ? searchHint : t`搜索日志`}
            title={inPanel ? searchHint : undefined}
            materialVariant={liquid ? "field" : "control"}
            value={c.query}
            onValueChange={c.setQuery}
          />
        </div>
        {inPanel ? (
          <FilterPopover
            label={t`筛选日志`}
            count={count}
            canClear={hasFilters && !c.busy}
            onClear={clearFilters}
          >
            {fields}
          </FilterPopover>
        ) : wide ? (
          <div
            data-activity-filter-options=""
            className="flex shrink-0 items-center gap-1.5"
          >
            {filters.map((filter) => (
              <FilterSelect
                key={filter.label}
                {...filter}
                disabled={c.busy}
                compact={!liquid}
              />
            ))}
            {hasFilters ? (
              <Button
                variant="ghost"
                size={liquid ? "default" : "xs"}
                disabled={c.busy}
                onClick={clearFilters}
                aria-label={t`清除筛选`}
                title={t`清除筛选`}
              >
                <X data-icon="inline-start" />
                <Trans>清除</Trans>
              </Button>
            ) : null}
          </div>
        ) : (
          <DialogTrigger asChild>
            <Button
              variant={hasFilters ? "soft" : "outline"}
              size={liquid ? "icon" : "icon-sm"}
              aria-label={t`筛选日志`}
              aria-description={hasFilters ? t`已启用筛选条件` : undefined}
            >
              <ListFilter />
            </Button>
          </DialogTrigger>
        )}
        <DialogLayoutContent
          placement="responsive-sheet"
          className="md:max-w-sm"
          showCloseButton={false}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>筛选日志</Trans>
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
                  disabled={c.busy}
                  onClick={() => {
                    clearFilters();
                    setOpen(false);
                  }}
                >
                  <X data-icon="inline-start" />
                  <Trans>清除筛选</Trans>
                </Button>
              </div>
            ) : null}
          </DialogLayoutBody>
        </DialogLayoutContent>
      </div>
    </Dialog>
  );
}
