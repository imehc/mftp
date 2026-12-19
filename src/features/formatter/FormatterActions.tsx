import { Plural, Trans, useLingui } from "@lingui/react/macro";
import {
  ArrowDownAZ,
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
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { type FormatterController, INDENT_OPTIONS } from "./use-formatter";

export function FormatterActions({
  controller: c,
}: {
  controller: FormatterController;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const searchOnClose = useRef(false);
  const empty = !c.value.trim();

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="soft"
        size={desktop ? "sm" : "icon-sm"}
        aria-label={t`格式化`}
        title={t`格式化`}
        onClick={c.handleFormat}
        disabled={empty || !c.isDocValid}
      >
        <Braces data-icon={desktop ? "inline-start" : undefined} />
        {desktop ? <Trans>格式化</Trans> : null}
      </Button>

      {c.language.minify ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t`压缩`}
          title={t`压缩`}
          className="hidden md:inline-flex"
          onClick={c.handleMinify}
          disabled={empty || !c.isDocValid}
        >
          <Minimize2 data-icon="inline-start" />
          <Trans>压缩</Trans>
        </Button>
      ) : null}

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t`搜索`}
        title={t`搜索`}
        className="hidden md:inline-flex"
        onClick={c.handleSearch}
        disabled={!c.value}
      >
        <Search />
      </Button>

      <CopyButton
        variant="ghost"
        size={desktop ? "sm" : "icon-sm"}
        value={c.value}
        disabled={!c.value}
        showLabel={desktop}
        onError={(error) => toast.error(describeError(error, t))}
      />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`更多操作`}
            title={t`更多操作`}
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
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
            onValueChange={(value) => {
              const next = INDENT_OPTIONS.find((item) => item.id === value);
              if (next) c.setIndent(next.id);
            }}
            className="md:hidden"
          >
            {INDENT_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.id} value={option.id}>
                {option.spaces ? (
                  <Plural
                    value={{ spaces: option.spaces }}
                    one="# 空格"
                    other="# 空格"
                  />
                ) : (
                  "Tab"
                )}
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
    </div>
  );
}
