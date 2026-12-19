import { Trans, useLingui } from "@lingui/react/macro";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  File,
  FolderPlus,
  FolderUp,
  Home,
  Pencil,
  RefreshCw,
  Search,
  Upload,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import PromptDialog from "~/components/ui/prompt-dialog";
import { SearchInput } from "~/components/workbench";
import {
  sftpColumnLabel,
  type SortKey,
  type SortState,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import SftpPathBreadcrumb from "~/features/ssh-sftp/components/sftp/SftpPathBreadcrumb";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import { isMobilePlatform } from "~/lib/platform";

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
  trailingPrefix,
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
  trailingPrefix?: ReactNode;
}) {
  const { t } = useLingui();
  const [editingPath, setEditingPath] = useState(false);
  const [draftPath, setDraftPath] = useState("");
  const [mobilePathOpen, setMobilePathOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const sortKeys: SortKey[] = ["name", "mtime", "type", "size"];
  const mobile = isMobilePlatform();
  const showMobileFilter =
    Boolean(onFilterChange) && (mobileFilterOpen || filter.length > 0);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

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

  async function copyCwd() {
    if (!cwd) return;
    try {
      await copyPlainText(cwd);
      setCopiedPath(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(
        () => setCopiedPath(false),
        1600,
      );
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <div className="border-border/80 bg-background flex min-w-0 shrink-0 flex-col border-b">
      <div className="flex min-h-11 min-w-0 items-center gap-1.5 px-2.5">
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`上级目录`}
            title={t`上级目录`}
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
            title={t`主目录`}
            onClick={onHome}
            disabled={loading}
          >
            <Home />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`刷新`}
            title={t`刷新`}
            onClick={onRefresh}
            disabled={loading || !cwd}
          >
            <RefreshCw
              className={loading ? "motion-safe:animate-spin" : undefined}
            />
          </Button>
        </div>

        {/* 移动端：紧凑路径下拉菜单 */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="border-border/80 bg-muted/35 min-w-16 flex-1 justify-between rounded-lg border px-2.5 md:hidden"
              aria-label={t`目录操作`}
              title={cwd ?? undefined}
            >
              <span className="min-w-0 truncate font-mono text-xs [direction:rtl] [unicode-bidi:plaintext]">
                {cwd ?? "…"}
              </span>
              <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onSelect={onHome} disabled={loading}>
              <Home />
              {t`主目录`}
            </DropdownMenuItem>
            {onNavigate && cwd ? (
              <DropdownMenuItem
                onSelect={() => setMobilePathOpen(true)}
                disabled={loading}
              >
                <Pencil />
                {t`编辑路径`}
              </DropdownMenuItem>
            ) : null}
            {cwd ? (
              <DropdownMenuItem onSelect={() => void copyCwd()}>
                <Copy />
                {t`复制路径`}
              </DropdownMenuItem>
            ) : null}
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

        {/* 桌面端：一体式轻描边路径栏（可点击面包屑 + 原位输入 + 一键复制） */}
        <div className="border-border/80 bg-muted/35 focus-within:border-primary/60 focus-within:bg-background hidden h-8 min-w-0 flex-1 items-center gap-1 rounded-lg border px-2 transition-colors md:flex pointer-coarse:h-11">
          {editingPath ? (
            <input
              data-slot="input"
              autoFocus
              value={draftPath}
              aria-label={t`输入远端路径`}
              onChange={(event) => setDraftPath(event.target.value)}
              onBlur={commitPath}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.key === "Process") {
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitPath();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setEditingPath(false);
                }
              }}
              className="min-w-0 flex-1 bg-transparent font-mono text-base outline-none md:text-xs"
            />
          ) : cwd ? (
            <>
              <SftpPathBreadcrumb
                cwd={cwd}
                loading={loading}
                onNavigate={onNavigate}
                onStartEdit={startEditPath}
              />
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => void copyCwd()}
                  aria-label={t`复制路径`}
                  title={t`复制路径`}
                  className="text-muted-foreground/75 hover:bg-accent hover:text-foreground cursor-pointer rounded p-1 transition-colors"
                >
                  {copiedPath ? (
                    <Check className="text-success size-3" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                </button>
                {onNavigate ? (
                  <button
                    type="button"
                    onClick={startEditPath}
                    disabled={loading}
                    aria-label={t`编辑路径`}
                    title={t`编辑路径`}
                    className="text-muted-foreground/75 hover:bg-accent hover:text-foreground cursor-pointer rounded p-1 transition-colors"
                  >
                    <Pencil className="size-3" />
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <span className="text-muted-foreground font-mono text-xs">…</span>
          )}
        </div>

        {/* 目录内实时筛选：与路径栏同高、同圆角、同轻描边。 */}
        {onFilterChange ? (
          <div className="hidden w-36 shrink-0 md:block lg:w-44">
            <SearchInput
              value={filter}
              disabled={!cwd}
              onValueChange={onFilterChange}
              placeholder={t`筛选当前目录`}
              aria-label={t`筛选当前目录`}
            />
          </div>
        ) : null}

        <div className="flex shrink-0 items-center gap-0.5">
          {trailingPrefix}
          {onFilterChange ? (
            <Button
              variant={showMobileFilter ? "soft" : "ghost"}
              size="icon-sm"
              className="md:hidden"
              aria-label={t`筛选当前目录`}
              title={t`筛选当前目录`}
              aria-pressed={showMobileFilter}
              disabled={!cwd}
              onClick={() => {
                if (showMobileFilter) {
                  setMobileFilterOpen(false);
                  if (filter) onFilterChange("");
                } else {
                  setMobileFilterOpen(true);
                }
              }}
            >
              <Search />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`新建`}
            title={t`新建文件夹`}
            onClick={onCreate}
            disabled={!cwd || busy}
          >
            <FolderPlus />
          </Button>
          {mobile ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`上传文件`}
              title={t`上传文件`}
              onClick={onUpload}
              disabled={!cwd || busy}
            >
              <Upload />
            </Button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t`上传`}
                  title={t`上传`}
                  disabled={!cwd || busy}
                >
                  <Upload />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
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
          )}
        </div>
      </div>
      {showMobileFilter && onFilterChange ? (
        <div className="border-border/60 border-t px-2.5 py-2 md:hidden">
          <SearchInput
            value={filter}
            disabled={!cwd}
            onValueChange={onFilterChange}
            placeholder={t`筛选当前目录`}
            aria-label={t`筛选当前目录`}
          />
        </div>
      ) : null}
      {onNavigate ? (
        <PromptDialog
          open={mobilePathOpen}
          title={t`编辑路径`}
          placeholder="/path/to/dir"
          initialValue={cwd ?? "/"}
          onOpenChange={setMobilePathOpen}
          onConfirm={(value) => {
            const next = value.trim();
            setMobilePathOpen(false);
            if (next && next !== cwd) onNavigate(next);
          }}
        />
      ) : null}
    </div>
  );
}
