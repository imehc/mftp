import { Trans, useLingui } from "@lingui/react/macro";
import {
  ArrowUp,
  ChevronDown,
  File,
  FolderPlus,
  FolderUp,
  Home,
  Pencil,
  RefreshCw,
  Search,
  Upload,
} from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import {
  sftpColumnLabel,
  type SortKey,
  type SortState,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";

export default function SftpToolbar({
  cwd,
  loading,
  busy,
  filter = "",
  onFilterChange,
  onNavigate,
  onHome,
  onParent,
  onRefresh,
  onCreate,
  onUpload,
  onUploadDir,
  sort,
  onSort,
}: {
  cwd: string | null;
  loading: boolean;
  busy: boolean;
  filter?: string;
  onFilterChange?: (value: string) => void;
  onNavigate?: (path: string) => void;
  onHome: () => void;
  onParent: () => void;
  onRefresh: () => void;
  onCreate: () => void;
  onUpload: () => void;
  onUploadDir: () => void;
  sort: SortState;
  onSort: (key: SortKey) => void;
}) {
  const { t } = useLingui();
  const [editingPath, setEditingPath] = useState(false);
  const [draftPath, setDraftPath] = useState("");
  const sortKeys: SortKey[] = ["name", "mtime", "type", "size"];

  const segments = cwd ? cwd.split("/").filter(Boolean) : [];

  function startEditPath() {
    if (!cwd || loading) return;
    setDraftPath(cwd);
    setEditingPath(true);
  }

  function commitPath() {
    const next = draftPath.trim();
    setEditingPath(false);
    if (next && next !== cwd) {
      onNavigate?.(next);
    }
  }

  return (
    <div className="flex min-h-11 min-w-0 shrink-0 items-center gap-1 border-b px-3">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t`上级目录`}
        onClick={onParent}
        disabled={loading || !cwd || cwd === "/"}
      >
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="hidden md:inline-flex"
        aria-label={t`主目录`}
        onClick={onHome}
        disabled={loading}
      >
        <Home />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t`刷新`}
        onClick={onRefresh}
        disabled={loading || !cwd}
      >
        <RefreshCw
          className={loading ? "motion-safe:animate-spin" : undefined}
        />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="min-w-16 flex-1 justify-between px-2 md:hidden"
            aria-label={t`目录操作`}
            title={cwd ?? undefined}
          >
            <span className="min-w-0 truncate font-mono text-xs">
              {cwd ?? "…"}
            </span>
            <ChevronDown className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="ui-density-adaptive w-48">
          <DropdownMenuItem onSelect={onHome} disabled={loading}>
            <Home />
            {t`主目录`}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{t`排序`}</DropdownMenuLabel>
          {sortKeys.map((key) => (
            <DropdownMenuItem key={key} onSelect={() => onSort(key)}>
              <span className="flex-1">{sftpColumnLabel(key)}</span>
              {sort.key === key ? (
                <span className="text-muted-foreground text-xs">
                  {sort.direction === "asc" ? t`升序` : t`降序`}
                </span>
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* 桌面端：可点击面包屑 + 原位无框路径输入 */}
      <div className="hidden min-w-0 flex-1 items-center gap-0.5 overflow-hidden md:flex">
        {editingPath ? (
          <input
            autoFocus
            value={draftPath}
            aria-label={t`输入远端路径`}
            onChange={(event) => setDraftPath(event.target.value)}
            onBlur={commitPath}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitPath();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setEditingPath(false);
              }
            }}
            className="border-primary min-w-0 flex-1 border-b bg-transparent py-0.5 font-mono text-xs outline-none"
          />
        ) : cwd ? (
          <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden font-mono text-xs">
            <button
              type="button"
              onClick={() => onNavigate?.("/")}
              disabled={loading || cwd === "/" || !onNavigate}
              className="text-muted-foreground hover:bg-accent hover:text-foreground shrink-0 cursor-pointer rounded px-1 py-0.5 transition-colors disabled:pointer-events-none"
            >
              /
            </button>
            {segments.map((segment, index) => {
              const target = `/${segments.slice(0, index + 1).join("/")}`;
              const last = index === segments.length - 1;
              return (
                <span
                  key={target}
                  className="flex min-w-0 items-center gap-0.5"
                >
                  {index > 0 ? (
                    <span
                      aria-hidden
                      className="text-muted-foreground/50 shrink-0"
                    >
                      /
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      last ? startEditPath() : onNavigate?.(target)
                    }
                    disabled={loading || !onNavigate}
                    title={last ? t`点击编辑路径` : target}
                    className={
                      last
                        ? "text-foreground hover:bg-accent truncate rounded px-1 py-0.5 font-medium transition-colors"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground truncate rounded px-1 py-0.5 transition-colors"
                    }
                  >
                    {segment}
                  </button>
                </span>
              );
            })}
            {onNavigate ? (
              <button
                type="button"
                onClick={startEditPath}
                disabled={loading}
                aria-label={t`编辑路径`}
                title={t`编辑路径`}
                className="text-muted-foreground/70 hover:bg-accent hover:text-foreground ml-1 shrink-0 cursor-pointer rounded p-1 transition-colors"
              >
                <Pencil className="size-3" />
              </button>
            ) : null}
          </div>
        ) : (
          <span className="text-muted-foreground font-mono text-xs">…</span>
        )}
      </div>

      {/* 目录内无框实时筛选 */}
      {onFilterChange ? (
        <div className="relative hidden w-36 shrink-0 lg:block">
          <Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2"
          />
          <Input
            type="search"
            value={filter}
            disabled={!cwd}
            onChange={(event) => onFilterChange(event.target.value)}
            placeholder={t`筛选当前目录`}
            aria-label={t`筛选当前目录`}
            className="bg-muted/35 focus-visible:bg-background h-7 pl-7 text-xs"
          />
        </div>
      ) : null}

      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t`新建`}
          onClick={onCreate}
          disabled={!cwd || busy}
        >
          <FolderPlus />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`上传`}
              disabled={!cwd || busy}
            >
              <Upload />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ui-density-adaptive">
            <DropdownMenuItem onSelect={onUpload}>
              <File />
              <Trans>上传文件</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onUploadDir}>
              <FolderUp />
              <Trans>上传文件夹</Trans>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
