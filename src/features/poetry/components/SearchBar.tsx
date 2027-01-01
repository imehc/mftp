import { Trans, useLingui } from "@lingui/react/macro";
import { ChevronDown, History, Trash2, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { MaterialDialogSurface } from "~/components/liquid-glass/dialog/MaterialDialogSurface";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { SearchInput } from "~/components/workbench";
import type { PoetrySearchScope } from "~/types";

import { usePoetryLiquid } from "../poetry-material";

interface SearchBarProps {
  input: string;
  scope: PoetrySearchScope;
  history: string[];
  /** 在范围标签右侧渲染（如合集筛选）。 */
  filterSlot?: ReactNode;
  onInputChange: (value: string) => void;
  onScopeChange: (scope: PoetrySearchScope) => void;
  onSubmit?: (query: string) => void;
  onRemoveHistory?: (query: string) => void;
  onClearHistory?: () => void;
}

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

export default function SearchBar({
  input,
  scope,
  history,
  filterSlot,
  onInputChange,
  onScopeChange,
  onSubmit,
  onRemoveHistory,
  onClearHistory,
}: SearchBarProps) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const containerRef = useRef<HTMLDivElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (!historyOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setHistoryOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [historyOpen]);

  return (
    <div
      data-directory-bar={liquid ? "" : undefined}
      data-search-toolbar={liquid ? "" : undefined}
      data-liquid-toolbar=""
      className={
        liquid
          ? "poetry-search flex items-center"
          : "border-border/80 flex shrink-0 items-center gap-1.5 border-b px-3 py-2"
      }
    >
      <div
        ref={containerRef}
        className="relative min-w-0 flex-1"
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (next && !containerRef.current?.contains(next)) {
            setHistoryOpen(false);
          }
        }}
      >
        <SearchInput
          materialVariant={liquid ? "field" : "control"}
          value={input}
          onValueChange={(next) => {
            onInputChange(next);
            setHistoryOpen(false);
          }}
          onClear={() => {
            onInputChange("");
            setHistoryOpen(false);
          }}
          onFocus={() => setHistoryOpen(history.length > 0)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.key === "Process") {
              return;
            }
            if (event.key === "Enter" && input.trim()) {
              onSubmit?.(input.trim());
              setHistoryOpen(false);
            }
            if (event.key === "Escape") setHistoryOpen(false);
          }}
          placeholder={t`标题、作者、正文`}
          aria-label={t`搜索诗词`}
          trailing={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t`搜索范围`}
                  className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring ui-touch:h-8 ui-touch:px-2 inline-flex h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1.5 text-xs font-medium transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2"
                >
                  <span>
                    {SCOPES.find((item) => item.value === scope)?.label}
                  </span>
                  <ChevronDown aria-hidden className="size-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={scope}
                  onValueChange={(value) =>
                    onScopeChange(value as PoetrySearchScope)
                  }
                >
                  {SCOPES.map((item) => (
                    <DropdownMenuRadioItem key={item.value} value={item.value}>
                      {item.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
        {historyOpen && history.length > 0 ? (
          <div
            onMouseDown={(event) => event.preventDefault()}
            className={
              liquid
                ? "poetry-history absolute inset-x-0 top-full isolate z-20 mt-2 rounded-2xl"
                : "border-border bg-popover absolute inset-x-0 top-full z-20 mt-1 overscroll-contain rounded-lg border p-1 shadow-md max-md:max-h-56 max-md:overflow-y-auto"
            }
          >
            {liquid ? <MaterialDialogSurface /> : null}
            <div
              className={
                liquid
                  ? "max-h-[min(21rem,55vh)] overflow-y-auto overscroll-contain p-2"
                  : "contents"
              }
            >
              <div className="text-muted-foreground flex items-center justify-between px-2 py-1 text-[11px]">
                <span className="flex items-center gap-1">
                  <History className="size-3" aria-hidden />
                  <Trans>搜索历史</Trans>
                </span>
                {liquid ? (
                  <span className="flex items-center gap-2">
                    <Button
                      variant="destructive"
                      size="icon-xs"
                      aria-label={t`清空`}
                      title={t`清空`}
                      onClick={() => {
                        onClearHistory?.();
                        setHistoryOpen(false);
                      }}
                    >
                      <Trash2 />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-xs"
                      aria-label={t({ message: "关闭", context: "action" })}
                      onClick={() => setHistoryOpen(false)}
                    >
                      <X />
                    </Button>
                  </span>
                ) : (
                  <span className="flex items-center gap-2 max-md:gap-1">
                    <button
                      type="button"
                      className="hover:text-foreground cursor-pointer max-md:min-h-9 max-md:px-2"
                      onClick={() => {
                        onClearHistory?.();
                        setHistoryOpen(false);
                      }}
                    >
                      <Trans>清空</Trans>
                    </button>
                    <button
                      type="button"
                      className="hover:text-foreground cursor-pointer max-md:min-h-9 max-md:px-2"
                      onClick={() => setHistoryOpen(false)}
                    >
                      <Trans context="action">关闭</Trans>
                    </button>
                  </span>
                )}
              </div>
              {history.map((name) => (
                <div key={name} className="flex items-center gap-0.5">
                  <button
                    type="button"
                    className="hover:bg-accent min-w-0 flex-1 cursor-pointer truncate rounded-sm px-2 py-1.5 text-left text-xs max-md:min-h-11 max-md:px-3 max-md:text-sm"
                    onClick={() => {
                      onInputChange(name);
                      onSubmit?.(name);
                      setHistoryOpen(false);
                    }}
                  >
                    {name}
                  </button>
                  {liquid ? (
                    <Button
                      variant="destructive"
                      size="icon-xs"
                      aria-label={t`删除 ${name}`}
                      onClick={() => onRemoveHistory?.(name)}
                    >
                      <Trash2 />
                    </Button>
                  ) : (
                    <button
                      type="button"
                      // 变量名用 name，以复用目录里已有的 `删除 {name}` 而非新增近似条目。
                      aria-label={t`删除 ${name}`}
                      className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer rounded-sm p-1 max-md:flex max-md:size-10 max-md:items-center max-md:justify-center"
                      onClick={() => onRemoveHistory?.(name)}
                    >
                      <X className="size-3 max-md:size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {filterSlot}
    </div>
  );
}
