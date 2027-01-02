import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Copy,
  Download,
  Ellipsis,
  File as FileIcon,
  FileArchive,
  Folder,
  FolderInput,
  FolderOpen,
  Info,
  LoaderCircle,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "~/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useRecentPath } from "~/features/ssh-sftp/components/sftp/recent-paths";
import {
  entryType,
  formatMtime,
  formatSize,
  isArchive,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useMediaQuery } from "~/lib/use-media-query";
import type { SftpEntry } from "~/types";

import type { SftpAction } from "./sftp-actions";
import SftpActionsMobile from "./SftpActions.mobile";
import { useSftpActionsVisibility } from "./SftpActionsViewport";

interface RowProps {
  entry: SftpEntry;
  loading: boolean;
  disabled: boolean;
  onEnter: (path: string) => void;
  onInfo: (entry: SftpEntry) => void;
  onDownload: (entry: SftpEntry) => void;
  onExtract: (entry: SftpEntry) => void;
  onMove: (entry: SftpEntry) => void;
  onRename: (entry: SftpEntry) => void;
  onDelete: (entry: SftpEntry) => void;
}

const SftpRow = function SftpRow({
  entry,
  loading,
  disabled,
  onEnter,
  onInfo,
  onDownload,
  onExtract,
  onMove,
  onRename,
  onDelete,
}: RowProps) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const compact = !useDesktopLayout();
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  // 与虚拟列表估算使用同一口径：宽度和指针能力任一命中都算触控密度。
  const touchDensity = compact || coarsePointer;
  const canExtract = !entry.isDir && isArchive(entry.name);
  const recent = useRecentPath(entry.path);
  const [menuOpen, setMenuOpen] = useState(false);
  const { ref: actionsRef, visible: actionsVisible } = useSftpActionsVisibility(
    () => setMenuOpen(false),
  );

  async function copyPath() {
    try {
      await copyPlainText(entry.path);
      toast.success(t`已复制`);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  const actions: SftpAction[] = [
    { label: t`下载`, icon: Download, run: () => onDownload(entry) },
    { label: t`文件信息`, icon: Info, run: () => onInfo(entry) },
    { label: t`复制路径`, icon: Copy, run: () => void copyPath() },
    ...(canExtract
      ? [{ label: t`解压`, icon: FolderOpen, run: () => onExtract(entry) }]
      : []),
    { label: t`移动`, icon: FolderInput, run: () => onMove(entry) },
    { label: t`重命名`, icon: Pencil, run: () => onRename(entry) },
    {
      label: t`删除`,
      icon: Trash2,
      run: () => onDelete(entry),
      destructive: true,
    },
  ];

  const rowBody = (
    <div
      data-ssh-sftp-row=""
      className={cn(
        "group/sftp-row border-border/45 hover:bg-muted/45 grid grid-cols-(--sftp-list-columns) items-center border-b px-3 py-1 text-[13px] transition-colors max-md:grid-cols-[minmax(0,1fr)_auto] md:h-8 md:py-0",
        touchDensity && "min-h-14 py-1.5",
        menuOpen && "bg-muted/50",
        recent && "sftp-row-recent",
      )}
    >
      <button
        type="button"
        className="focus-visible:ring-ring flex min-w-0 cursor-pointer items-center gap-2 rounded-sm px-2 text-left outline-none focus-visible:ring-2 disabled:cursor-default"
        onClick={() => (entry.isDir ? onEnter(entry.path) : onInfo(entry))}
        disabled={disabled}
      >
        {loading ? (
          <LoaderCircle className="text-muted-foreground size-4 shrink-0 motion-safe:animate-spin" />
        ) : entry.isDir ? (
          <Folder className="text-primary size-4 shrink-0" />
        ) : canExtract ? (
          <FileArchive className="text-warning size-4 shrink-0" />
        ) : (
          <FileIcon className="text-muted-foreground size-4 shrink-0" />
        )}
        <span className="min-w-0">
          <span className="block truncate font-medium">{entry.name}</span>
          <span className="text-muted-foreground mt-0.5 block truncate text-xs tabular-nums md:hidden">
            {entry.isDir ? t`文件夹` : formatSize(entry.size)} ·{" "}
            {formatMtime(entry.mtime)}
          </span>
        </span>
      </button>
      <span className="text-muted-foreground hidden truncate px-2 text-left text-xs tabular-nums md:block">
        {formatMtime(entry.mtime)}
      </span>
      <span className="text-muted-foreground hidden truncate px-2 text-left text-xs md:block">
        {entryType(entry)}
      </span>
      <span className="text-muted-foreground hidden truncate px-2 text-right font-mono text-xs tabular-nums md:block">
        {entry.isDir ? "—" : formatSize(entry.size)}
      </span>
      <div
        ref={actionsRef}
        data-ssh-sftp-actions=""
        className="flex min-w-0 items-center justify-end gap-0.5 px-1"
      >
        {!actionsVisible ? null : compact ? (
          <SftpActionsMobile
            name={entry.name}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            actions={actions}
          />
        ) : (
          <>
            <ActionGroup
              aria-label={t`文件操作`}
              className="opacity-0 group-focus-within/sftp-row:opacity-100 group-hover/sftp-row:opacity-100 motion-safe:transition-opacity pointer-coarse:opacity-100"
            >
              <ActionGroupItem
                variant="ghost"
                size="icon-xs"
                title={t`下载`}
                aria-label={t`下载`}
                onClick={() => onDownload(entry)}
              >
                <Download />
              </ActionGroupItem>
              {canExtract ? (
                <ActionGroupItem
                  variant="ghost"
                  size="icon-xs"
                  title={t`解压`}
                  aria-label={t`解压`}
                  onClick={() => onExtract(entry)}
                >
                  <FolderOpen />
                </ActionGroupItem>
              ) : null}
            </ActionGroup>
            <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size={liquid ? "icon" : "icon-xs"}
                  title={t`更多`}
                  aria-label={t`更多文件操作`}
                  className={cn(
                    !menuOpen &&
                      "md:opacity-0 md:group-focus-within/sftp-row:opacity-100 md:group-hover/sftp-row:opacity-100 pointer-coarse:opacity-100",
                  )}
                >
                  <Ellipsis className={liquid ? "size-3.5" : undefined} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-36">
                <DropdownMenuGroup>
                  {actions.map(({ label, icon: Icon, run, destructive }) => (
                    <div key={label}>
                      {destructive ? <DropdownMenuSeparator /> : null}
                      <DropdownMenuItem
                        onSelect={run}
                        variant={destructive ? "destructive" : "default"}
                      >
                        <Icon />
                        {label}
                      </DropdownMenuItem>
                    </div>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
    </div>
  );

  if (compact) return rowBody;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{rowBody}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-40">
        {entry.isDir ? (
          <>
            <ContextMenuItem onSelect={() => onEnter(entry.path)}>
              <FolderOpen />
              {t`打开`}
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        ) : null}
        {actions.map(({ label, icon: Icon, run, destructive }) => (
          <div key={label}>
            {destructive ? <ContextMenuSeparator /> : null}
            <ContextMenuItem
              onSelect={run}
              variant={destructive ? "destructive" : "default"}
            >
              <Icon />
              {label}
            </ContextMenuItem>
          </div>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
};

export default SftpRow;
