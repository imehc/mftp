import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { type ColumnSizingState, useTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import {
  ChevronDown,
  ChevronUp,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import {
  type CSSProperties,
  type MouseEventHandler,
  type TouchEventHandler,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import PromptDialog from "~/components/ui/prompt-dialog";
import ConflictDialog from "~/features/ssh-sftp/components/sftp/ConflictDialog";
import DeleteConfirmDialog from "~/features/ssh-sftp/components/sftp/DeleteConfirmDialog";
import ExtractDialog from "~/features/ssh-sftp/components/sftp/ExtractDialog";
import FileInfoDialog from "~/features/ssh-sftp/components/sftp/FileInfoDialog";
import RemoteDirectoryPicker from "~/features/ssh-sftp/components/sftp/RemoteDirectoryPicker";
import {
  compareEntries,
  computeInitialSftpColumnSizing,
  type ConflictState,
  defaultSortDirection,
  type DirectoryPickerState,
  type InfoState,
  loadingLabel,
  parentPath,
  type PromptState,
  sameColumnSizing,
  SFTP_ROW_HEIGHT,
  SFTP_ROW_HEIGHT_TOUCH,
  sftpColumnLabel,
  sftpColumns,
  sftpFeatures,
  sftpHeaderHeight,
  type SortKey,
  type SortState,
  validPlainName,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import SftpRow from "~/features/ssh-sftp/components/sftp/SftpRow";
import { useSftpNavigation } from "~/features/ssh-sftp/components/sftp/useSftpNavigation";
import { useSftpRemoteActions } from "~/features/ssh-sftp/components/sftp/useSftpRemoteActions";
import { useSftpTransferActions } from "~/features/ssh-sftp/components/sftp/useSftpTransferActions";
import { fileInfoQuery } from "~/features/ssh-sftp/queries";
import { useRsyncIntegration } from "~/features/ssh-sftp/rsync/integration";
import { describeError } from "~/lib/errors";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useMediaQuery } from "~/lib/use-media-query";
import type { Session, SftpEntry } from "~/types";

import SftpToolbar from "./SftpToolbar";

interface Props {
  session: Session;
}

export default function SftpPanel({ session }: Props) {
  const { t } = useLingui();
  // 目录名规则与上传/下载共用，放在表单层以便错误就近展示。
  const validateName = (value: string) =>
    validPlainName(value) ? null : t`名称不能为空，且不能包含斜杠`;
  const sessionId = session.id;
  const compact = !useDesktopLayout();
  // 宽屏平板同样是触摸输入：行高按输入方式而不是屏宽决定。
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  const touchDensity = compact || coarsePointer;
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const userResizedColumnsRef = useRef(false);
  const { cwd, entries, loading, loadingAction, loadError, load, goHome } =
    useSftpNavigation(session);
  const rsync = useRsyncIntegration({
    sessionId,
    onUploaded: async () => {
      if (cwd) await load(cwd);
    },
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [filterCwd, setFilterCwd] = useState<string | null>(null);
  if (filterCwd !== cwd) {
    setFilterCwd(cwd);
    if (filter) setFilter("");
  }
  const [sort, setSort] = useState<SortState>({
    key: "name",
    direction: "asc",
  });
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [infoEntry, setInfoEntry] = useState<SftpEntry | null>(null);
  const fileInfo = useQuery({
    ...fileInfoQuery(sessionId, infoEntry?.path ?? ""),
    enabled: !!infoEntry,
    staleTime: 0,
  });
  const info: InfoState = infoEntry
    ? {
        entry: infoEntry,
        details: fileInfo.data ?? null,
        loading: fileInfo.isLoading,
      }
    : null;
  useEffect(() => {
    if (fileInfo.error) toast.error(describeError(fileInfo.error, t));
  }, [fileInfo.error, t]);
  const [directoryPicker, setDirectoryPicker] =
    useState<DirectoryPickerState>(null);
  const [conflict, setConflict] = useState<ConflictState>(null);
  const {
    onUpload,
    onDownload,
    onUploadDir,
    downloadDirWithName,
    uploadDirWithPromptName,
  } = useSftpTransferActions({
    sessionId,
    cwd,
    load,
    setPrompt,
    setConflict,
    rsync,
  });
  const {
    extractTarget,
    setExtractTarget,
    deleteTarget,
    setDeleteTarget,
    onExtract,
    chooseExtractParent,
    confirmExtract,
    onMove,
    doMkdir,
    doRename,
    confirmDelete,
  } = useSftpRemoteActions({
    sessionId,
    cwd,
    load,
    setBusy,
    setPrompt,
    setConflict,
    setDirectoryPicker,
  });
  const normalizedFilter = filter.trim().toLowerCase();
  const visibleEntries = normalizedFilter
    ? entries.filter((entry) =>
        entry.name.toLowerCase().includes(normalizedFilter),
      )
    : entries;
  const sortedEntries = [...visibleEntries].sort((a, b) =>
    compareEntries(a, b, sort),
  );
  const table = useTable({
    data: sortedEntries,
    columns: sftpColumns,
    features: sftpFeatures,
    columnResizeMode: "onChange",
    state: {
      columnSizing,
    },
    onColumnSizingChange: setColumnSizing,
    enableColumnResizing: true,
  });
  const rows = table.getRowModel().rows;
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () =>
      touchDensity ? SFTP_ROW_HEIGHT_TOUCH : SFTP_ROW_HEIGHT,
    overscan: 12,
    scrollMargin: compact ? 0 : sftpHeaderHeight,
  });
  useVirtualizerFontSize(rowVirtualizer);
  const headerGroup = table.getHeaderGroups()[0];
  const listColumnStyle = {
    "--sftp-list-columns": headerGroup.headers
      .map((header) => {
        if (!compact) return `${header.getSize()}px`;
        if (header.column.id === "name") return "minmax(0, 1fr)";
        if (header.column.id === "size") return "5rem";
        if (header.column.id === "actions") return "3.5rem";
        return "0px";
      })
      .join(" "),
  } as CSSProperties;
  useEffect(() => {
    const element = listScrollRef.current;
    if (!element) return;
    userResizedColumnsRef.current = false;

    const fitColumns = (width: number) => {
      if (userResizedColumnsRef.current) return;
      const next = computeInitialSftpColumnSizing(width);
      setColumnSizing((current) =>
        sameColumnSizing(current, next) ? current : next,
      );
    };

    fitColumns(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? element.clientWidth;
      fitColumns(width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [sessionId]);

  const toggleSort = (key: SortKey) => {
    setSort((current) =>
      current.key === key
        ? {
            key,
            direction: current.direction === "asc" ? "desc" : "asc",
          }
        : {
            key,
            direction: defaultSortDirection(key),
          },
    );
  };

  const showInfo = (entry: SftpEntry) => setInfoEntry(entry);

  return (
    <div className="bg-background flex h-full flex-col">
      <SftpToolbar
        cwd={cwd}
        loading={loading}
        busy={!!busy}
        filter={filter}
        onFilterChange={setFilter}
        onNavigate={(path) => void load(path)}
        onHome={() => void goHome()}
        onParent={() => cwd && void load(parentPath(cwd), "parent")}
        onRefresh={() => cwd && void load(cwd, "refresh")}
        onCreate={() => setPrompt({ kind: "mkdir" })}
        onUpload={onUpload}
        onUploadDir={onUploadDir}
        sort={sort}
        onSort={toggleSort}
      />

      {rsync.notice}

      {busy ? (
        <div className="border-border bg-muted/50 text-muted-foreground flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <RefreshCw className="size-3 motion-safe:animate-spin" />
          <span className="text-foreground min-w-0 truncate">{busy}</span>
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b p-3 text-sm"
        >
          <span className="min-w-0 flex-1">{describeError(loadError)}</span>
          <Button
            variant="outline"
            density="adaptive"
            onClick={() => (cwd ? void load(cwd, "refresh") : void goHome())}
          >
            <Trans>重试</Trans>
          </Button>
        </div>
      ) : null}
      {/* 文件列表 */}
      <div
        ref={listScrollRef}
        className="app-scroll-safe-end relative min-h-0 flex-1 overflow-y-auto"
      >
        {loading && entries.length === 0 ? (
          <div className="text-muted-foreground flex h-full items-center justify-center gap-2 text-sm">
            <LoaderCircle className="size-4 motion-safe:animate-spin" />
            <Trans>加载中…</Trans>
          </div>
        ) : !loading && !loadError && sortedEntries.length === 0 ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FolderOpen />
              </EmptyMedia>
              <EmptyTitle>
                {normalizedFilter ? (
                  <Trans>当前筛选无匹配文件</Trans>
                ) : (
                  <Trans>空目录</Trans>
                )}
              </EmptyTitle>
              {normalizedFilter ? (
                <Button variant="soft" size="sm" onClick={() => setFilter("")}>
                  <Trans>清除筛选</Trans>
                </Button>
              ) : null}
            </EmptyHeader>
          </Empty>
        ) : (
          <div
            key={cwd ?? "sftp-root"}
            className={cn(
              "sftp-list-content transition-opacity duration-150 ease-out",
              loading && !busy && "opacity-60",
            )}
            style={listColumnStyle}
          >
            <div className="border-border bg-background text-muted-foreground sticky top-0 z-10 hidden grid-cols-(--sftp-list-columns) border-b px-3 text-xs font-medium md:grid">
              {headerGroup.headers.map((header) => {
                const id = header.column.id;
                const sortable = id !== "actions";
                return (
                  <ResizableHeader
                    key={header.id}
                    hidden={compact && (id === "mtime" || id === "type")}
                    label={sftpColumnLabel(id)}
                    sortKey={sortable ? (id as SortKey) : undefined}
                    sort={sort}
                    alignEnd={id === "actions"}
                    canResize={header.column.getCanResize()}
                    isResizing={header.column.getIsResizing()}
                    onResizeStart={() => {
                      userResizedColumnsRef.current = true;
                    }}
                    onResizeMouseDown={header.getResizeHandler()}
                    onResizeTouchStart={header.getResizeHandler()}
                    onSort={toggleSort}
                  />
                );
              })}
            </div>
            <div
              className="relative"
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index];
                if (!row) return null;
                const entry = row.original;
                return (
                  <div
                    key={row.id}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    className="absolute top-0 left-0 w-full"
                    style={{
                      transform: `translateY(${virtualRow.start - (compact ? 0 : sftpHeaderHeight)}px)`,
                    }}
                  >
                    <SftpRow
                      entry={entry}
                      loading={loadingAction === `enter:${entry.path}`}
                      disabled={loading}
                      onEnter={(path) => load(path, `enter:${path}`)}
                      onInfo={showInfo}
                      onDownload={onDownload}
                      onExtract={onExtract}
                      onMove={onMove}
                      onRename={(e) =>
                        setPrompt({
                          kind: "rename",
                          entry: e,
                        })
                      }
                      onDelete={setDeleteTarget}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {loading && entries.length > 0 && !busy ? (
          <div className="bg-background/70 animate-in fade-in-0 absolute inset-0 z-20 flex items-center justify-center backdrop-blur-[1px] duration-150">
            <div className="border-border bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-1 flex items-center gap-2 rounded-md border px-3 py-2 text-sm shadow-sm duration-150">
              <LoaderCircle className="text-muted-foreground size-4 animate-spin" />
              {loadingLabel(loadingAction)}
            </div>
          </div>
        ) : null}
      </div>

      <PromptDialog
        open={prompt?.kind === "mkdir"}
        title={t`新建文件夹`}
        placeholder={t`文件夹名称`}
        confirmText={t`创建`}
        validate={validateName}
        onOpenChange={(o) => !o && setPrompt(null)}
        onConfirm={doMkdir}
      />
      <PromptDialog
        open={prompt?.kind === "rename"}
        title={t`重命名`}
        initialValue={prompt?.kind === "rename" ? prompt.entry.name : ""}
        confirmText={t`重命名`}
        validate={validateName}
        onOpenChange={(o) => !o && setPrompt(null)}
        onConfirm={(name) =>
          prompt?.kind === "rename" && doRename(prompt.entry, name)
        }
      />
      <PromptDialog
        open={prompt?.kind === "uploadDir"}
        title={t`上传文件夹`}
        initialValue={prompt?.kind === "uploadDir" ? prompt.initialName : ""}
        placeholder={t`远端文件夹名称`}
        confirmText={t`继续`}
        validate={validateName}
        onOpenChange={(o) => !o && setPrompt(null)}
        onConfirm={(name) =>
          prompt?.kind === "uploadDir" &&
          void uploadDirWithPromptName(prompt.localDir, name)
        }
      />
      <PromptDialog
        open={prompt?.kind === "downloadDir"}
        title={t`下载文件夹`}
        initialValue={prompt?.kind === "downloadDir" ? prompt.initialName : ""}
        placeholder={t`本地文件夹名称`}
        confirmText={t`继续`}
        validate={validateName}
        onOpenChange={(o) => !o && setPrompt(null)}
        onConfirm={(name) =>
          prompt?.kind === "downloadDir" &&
          void downloadDirWithName(prompt.entry, name)
        }
      />

      <ExtractDialog
        extractTarget={extractTarget}
        directoryPickerOpen={!!directoryPicker}
        setExtractTarget={setExtractTarget}
        chooseExtractParent={chooseExtractParent}
        confirmExtract={confirmExtract}
      />

      <RemoteDirectoryPicker
        open={!!directoryPicker}
        title={directoryPicker?.title ?? ""}
        sessionId={sessionId}
        initialPath={directoryPicker?.initialPath ?? cwd ?? "/"}
        disabledPath={directoryPicker?.disabledPath}
        onOpenChange={(o) => !o && setDirectoryPicker(null)}
        onSelect={(path) => directoryPicker?.onSelect(path)}
      />

      <ConflictDialog
        open={!!conflict}
        name={conflict?.name ?? ""}
        incomingLabel={conflict?.incomingLabel ?? t`文件夹`}
        initialIncomingName={conflict?.initialIncomingName}
        initialExistingName={conflict?.initialExistingName}
        onOpenChange={(o) => !o && setConflict(null)}
        onResolve={(resolution) => {
          const c = conflict;
          setConflict(null);
          if (c)
            void c.run(resolution).catch((e) => toast.error(describeError(e)));
        }}
      />

      <FileInfoDialog
        info={info}
        onOpenChange={(o) => !o && setInfoEntry(null)}
      />

      <DeleteConfirmDialog
        target={deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />

      {rsync.dialog}
    </div>
  );
}

function ResizableHeader({
  hidden,
  label,
  sortKey,
  sort,
  alignEnd = false,
  canResize,
  isResizing,
  onResizeStart,
  onResizeMouseDown,
  onResizeTouchStart,
  onSort,
}: {
  hidden?: boolean;
  label: string;
  sortKey?: SortKey;
  sort: SortState;
  alignEnd?: boolean;
  canResize: boolean;
  isResizing: boolean;
  onResizeStart: () => void;
  onResizeMouseDown: MouseEventHandler<HTMLDivElement>;
  onResizeTouchStart: TouchEventHandler<HTMLDivElement>;
  onSort: (key: SortKey) => void;
}) {
  if (hidden) return <span aria-hidden />;
  const active = sortKey != null && sort.key === sortKey;
  const Icon = sort.direction === "asc" ? ChevronUp : ChevronDown;
  return (
    <div className="border-border/70 relative min-w-0 border-r last:border-r-0">
      <button
        type="button"
        className={cn(
          "hover:text-foreground flex h-8 w-full min-w-0 items-center gap-1 px-2 text-left disabled:pointer-events-none",
          alignEnd && "justify-end text-right",
          active && "text-foreground",
        )}
        aria-sort={
          active
            ? sort.direction === "asc"
              ? "ascending"
              : "descending"
            : "none"
        }
        disabled={!sortKey}
        onClick={() => sortKey && onSort(sortKey)}
      >
        <span className="truncate">{label}</span>
        {active ? <Icon className="size-3 shrink-0" /> : null}
      </button>
      {canResize ? (
        <div
          role="separator"
          aria-orientation="vertical"
          className={cn(
            "absolute top-0 right-0 h-full w-2 cursor-col-resize touch-none select-none",
            "after:bg-border after:absolute after:top-1 after:right-0 after:h-6 after:w-px",
            "hover:after:bg-foreground/50",
            isResizing && "after:bg-primary",
          )}
          onMouseDown={(event) => {
            onResizeStart();
            onResizeMouseDown(event);
          }}
          onTouchStart={(event) => {
            onResizeStart();
            onResizeTouchStart(event);
          }}
        />
      ) : null}
    </div>
  );
}
