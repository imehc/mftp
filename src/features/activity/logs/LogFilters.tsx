import { Trans, useLingui } from "@lingui/react/macro";
import { ListFilter, Search, X } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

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
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Record<string, string>;
  disabled: boolean;
  compact?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        size={compact ? "sm" : "default"}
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

/** 日志筛选带：与待办、MCP 工具目录共享紧凑 h-7.5 轻描边搜索框与同高筛选下拉。 */
export default function LogFilters({
  controller: c,
}: {
  controller: LogFilterController;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const wide = useDesktopLayout();
  const hasFilters =
    c.query.trim().length > 0 ||
    c.source !== "all" ||
    c.result !== "all" ||
    c.range !== "all";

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
  return (
    <div className="border-border/70 bg-canvas/40 flex shrink-0 flex-wrap items-center gap-1.5 border-b px-3 py-2 md:px-4">
      <div className="relative min-w-40 flex-1">
        <Search
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
        />
        <Input
          type="search"
          enterKeyHint="search"
          aria-label={t`搜索日志`}
          placeholder={t`搜索日志`}
          value={c.query}
          onChange={(e) => c.setQuery(e.target.value)}
          className="h-8 pr-9 pl-8 text-base md:pr-2.5 md:text-xs [&::-webkit-search-cancel-button]:hidden"
        />
        {c.query ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t`清除搜索`}
            onClick={() => c.setQuery("")}
            className="absolute top-1/2 right-1 -translate-y-1/2 md:hidden"
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      {wide ? (
        <div className="flex shrink-0 items-center gap-1.5">
          {filters.map((filter) => (
            <FilterSelect
              key={filter.label}
              {...filter}
              disabled={c.busy}
              compact
            />
          ))}
          {hasFilters ? (
            <Button
              variant="ghost"
              size="xs"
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
        <Button
          variant={hasFilters ? "soft" : "outline"}
          size="icon-sm"
          aria-label={t`筛选日志`}
          onClick={() => setOpen(true)}
        >
          <ListFilter />
        </Button>
      )}
      <Dialog open={open && !wide} onOpenChange={setOpen}>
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
            <FieldGroup density="compact">
              {filters.map((filter) => (
                <Field key={filter.label}>
                  <FieldLabel>{filter.label}</FieldLabel>
                  <FilterSelect {...filter} disabled={c.busy} />
                </Field>
              ))}
            </FieldGroup>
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
      </Dialog>
    </div>
  );
}
