import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpZA,
  Braces,
  CheckCircle2,
  Ellipsis,
  Eraser,
  Minimize2,
  Quote,
  Search,
} from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import FixedSelect from "~/components/FixedSelect";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import ActivityEntry from "~/features/activity/ActivityEntry";
import { BackLink } from "~/features/navigation/BackLink";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useMediaQuery } from "~/lib/use-media-query";

import { formatterLanguages } from "./languages";
import { type FormatterController, INDENT_OPTIONS } from "./use-formatter";

type FormatterControlsProps = {
  controller: FormatterController;
  liquid: boolean;
};

function IndentLabel({ spaces }: { spaces?: number }) {
  return spaces ? (
    <Plural value={{ spaces }} one="# 空格" other="# 空格" />
  ) : (
    "Tab"
  );
}

export function FormatterActions({
  controller: c,
  liquid,
}: FormatterControlsProps) {
  const { t } = useLingui();
  const active = useLiquidPageActive();
  const desktop = useDesktopLayout();
  const wide = useMediaQuery("(min-width: 64rem)");
  const showLabels = liquid ? wide : desktop;
  const iconSize = liquid && desktop ? "icon" : "icon-sm";
  const actionSize = showLabels ? (liquid ? "default" : "sm") : iconSize;
  const searchOnClose = useRef(false);
  const empty = !c.value.trim();
  const secondary = liquid ? "outline" : "ghost";

  const actions = (
    <>
      <Tooltip
        liquidMode="essential"
        open={active && !showLabels ? undefined : false}
      >
        <TooltipTrigger asChild>
          <Button
            data-slot="button"
            variant="soft"
            size={actionSize}
            aria-label={t`格式化`}
            title={active ? undefined : t`格式化`}
            onClick={c.handleFormat}
            disabled={empty || !c.isDocValid}
          >
            <Braces data-icon={showLabels ? "inline-start" : undefined} />
            {showLabels ? <Trans>格式化</Trans> : null}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t`格式化`}</TooltipContent>
      </Tooltip>

      {c.language.minify ? (
        <Tooltip
          liquidMode="essential"
          open={active && !showLabels ? undefined : false}
        >
          <TooltipTrigger asChild>
            <Button
              data-slot="button"
              variant={secondary}
              size={liquid ? actionSize : "sm"}
              aria-label={t`压缩`}
              title={active ? undefined : t`压缩`}
              className="hidden md:inline-flex"
              onClick={c.handleMinify}
              disabled={empty || !c.isDocValid}
            >
              <Minimize2
                data-icon={!liquid || showLabels ? "inline-start" : undefined}
              />
              {!liquid || showLabels ? <Trans>压缩</Trans> : null}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t`压缩`}</TooltipContent>
        </Tooltip>
      ) : null}

      <Tooltip liquidMode="essential" open={active ? undefined : false}>
        <TooltipTrigger asChild>
          <Button
            data-slot="button"
            variant={secondary}
            size={iconSize}
            aria-label={t`搜索`}
            title={active ? undefined : t`搜索`}
            className={
              liquid ? "ml-auto hidden md:inline-flex" : "hidden md:inline-flex"
            }
            onClick={c.handleSearch}
            disabled={!c.value}
          >
            <Search />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t`搜索`}</TooltipContent>
      </Tooltip>

      <CopyButton
        variant={secondary}
        size={actionSize}
        className={liquid && !desktop ? "ml-auto" : undefined}
        preserveLabel={liquid}
        value={c.value}
        disabled={!c.value}
        showLabel={showLabels}
        onError={(error) => toast.error(describeError(error, t))}
      />

      <DropdownMenu>
        <Tooltip liquidMode="essential" open={active ? undefined : false}>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild data-slot="dropdown-menu-trigger">
              <Button
                data-slot="dropdown-menu-trigger"
                variant={secondary}
                size={iconSize}
                aria-label={t`更多操作`}
                title={active ? undefined : t`更多操作`}
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>{t`更多操作`}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          align="end"
          className="min-w-40"
          onCloseAutoFocus={(event) => {
            if (!searchOnClose.current) return;
            event.preventDefault();
            searchOnClose.current = false;
            c.handleSearch();
          }}
        >
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="md:hidden"
              onSelect={c.handleMinify}
              disabled={empty || !c.isDocValid || !c.language.minify}
            >
              <Minimize2 />
              <Trans>压缩</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={c.handleValidate}
              disabled={empty || !c.language.validate}
            >
              <CheckCircle2 />
              <Trans>校验</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => c.handleSortKeys("asc")}
              disabled={empty || !c.isDocValid || !c.language.sortKeys}
            >
              <ArrowDownAZ />
              <Trans>键升序</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => c.handleSortKeys("desc")}
              disabled={empty || !c.isDocValid || !c.language.sortKeys}
            >
              <ArrowUpZA />
              <Trans>键降序</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={c.handleEscape}
              disabled={!c.value || !c.language.escape}
            >
              <Quote />
              <Trans>添加转义</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={c.handleUnescape}
              disabled={!c.value || !c.language.unescape}
            >
              <Quote />
              <Trans>移除转义</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator className="md:hidden" />
          <DropdownMenuLabel className="md:hidden">
            <Trans>选择缩进</Trans>
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={c.indent}
            onValueChange={c.setIndent}
            className="md:hidden"
          >
            {INDENT_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.id} value={option.id}>
                <IndentLabel spaces={option.spaces} />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              className="md:hidden"
              onSelect={() => {
                searchOnClose.current = true;
              }}
              disabled={!c.value}
            >
              <Search />
              <Trans>搜索</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => c.replaceDoc("")}
              disabled={!c.value}
            >
              <Eraser />
              <Trans>清空</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  const title = <Trans>格式化</Trans>;
  if (!liquid) {
    return (
      <ToolPageHeader
        liquidToolbar
        title={title}
        trailing={<div className="flex items-center gap-1">{actions}</div>}
      >
        {formatterLanguages.length === 1 ? (
          <span className="bg-muted/75 text-muted-foreground ml-1 inline-flex h-5 items-center rounded px-1.5 font-mono text-[11px] font-medium">
            {c.language.label}
          </span>
        ) : null}
      </ToolPageHeader>
    );
  }

  return (
    <>
      {desktop ? (
        <ToolPageHeader title={title} desktopMode="title-only" />
      ) : (
        <h1 className="sr-only">{title}</h1>
      )}
      <div
        data-window-toolbar=""
        data-search-toolbar=""
        data-liquid-toolbar=""
        data-tauri-drag-region="deep"
        className="flex shrink-0 flex-wrap items-center gap-(--formatter-toolbar-gap) px-(--formatter-page-gutter) py-(--formatter-toolbar-space)"
      >
        {!desktop ? (
          <Button asChild variant="outline" size="icon-sm">
            <BackLink to="/" aria-label={t`返回首页`} title={t`返回首页`}>
              <ArrowLeft />
            </BackLink>
          </Button>
        ) : null}
        {actions}
        {!desktop ? <ActivityEntry variant="header" /> : null}
      </div>
    </>
  );
}

export function FormatterIndent({
  controller: c,
  liquid,
}: FormatterControlsProps) {
  const { t } = useLingui();
  if (liquid) {
    return (
      <FixedSelect
        alignment="end"
        className="w-56 min-w-28 shrink"
        materialSize="sm"
        value={c.indent}
        onValueChange={c.setIndent}
      >
        <SelectTrigger size="sm" aria-label={t`选择缩进`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {INDENT_OPTIONS.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                <IndentLabel spaces={option.spaces} />
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </FixedSelect>
    );
  }
  return (
    <div
      role="group"
      aria-label={t`选择缩进`}
      className="border-border/70 hidden items-center gap-0.5 border-l pl-2.5 md:flex"
    >
      {INDENT_OPTIONS.map((option) => {
        const active = c.indent === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => c.setIndent(option.id)}
            className={cn(
              "focus-visible:ring-ring/50 min-h-9 cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 md:min-h-0 md:rounded md:px-1.5 md:py-0.5 md:text-[11px]",
              active
                ? "bg-accent-soft text-primary font-medium"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <IndentLabel spaces={option.spaces} />
          </button>
        );
      })}
    </div>
  );
}
