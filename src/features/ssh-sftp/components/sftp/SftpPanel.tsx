import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { type ColumnSizingState, useTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import { FolderOpen, FolderPlus, RefreshCw, Upload } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import PromptDialog from "~/components/ui/prompt-dialog";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useVirtualScrollMargin } from "~/components/workbench/use-virtual-scroll-margin";
import ConflictDialog from "~/features/ssh-sftp/components/sftp/ConflictDialog";
import DeleteConfirmDialog from "~/features/ssh-sftp/components/sftp/DeleteConfirmDialog";
import ExtractDialog from "~/features/ssh-sftp/components/sftp/ExtractDialog";
import FileInfoDialog from "~/features/ssh-sftp/components/sftp/FileInfoDialog";
import RemoteDirectoryPicker from "~/features/ssh-sftp/components/sftp/RemoteDirectoryPicker";
import { SftpActionsViewport } from "~/features/ssh-sftp/components/sftp/SftpActionsViewport";
import SftpHeaderCell from "~/features/ssh-sftp/components/sftp/SftpHeaderCell";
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
import { useSshPaneScroll } from "~/features/ssh-sftp/SshSftpMaterial";
import { describeError } from "~/lib/errors";
import { observeRootFontSize } from "~/lib/root-font-size";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useMediaQuery } from "~/lib/use-media-query";
import type { Session, SftpEntry } from "~/types";

import SftpToolbar from "./SftpToolbar";

interface Props {
  session: Session;
  visible?: boolean;
}

export default function SftpPanel({ session, visible = true }: Props) {
  const { t } = useLingui();
  const validateName = (value: string) =>
    validPlainName(value) ? null : t`名称不能为空，且不能包含斜杠`;
  const sessionId = session.id;
  const compact = !useDesktopLayout();
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  const touchDensity = compact || coarsePointer;
  const [listScroller, setListScroller] = useState<HTMLDivElement | null>(null);
  const { ref: scrollRef, liquid, topInset } = useSshPaneScroll(sessionId);
  const [rootSize, setRootSize] = useState(16);
  const [stacked, setStacked] = useState(false);
  useEffect(() => observeRootFontSize(setRootSize), []);
  const virtualMargin = useVirtualScrollMargin(listScroller, liquid, topInset);
  const scrollMargin = liquid
    ? virtualMargin.margin
    : compact
      ? 0
      : sftpHeaderHeight;
  const userResizedColumnsRef = useRef(false);
  const {
    cwd,
    entries,
    loading,
    loadingAction,
    loadError,
    load,
    goHome,
    retryLoad,
  } = useSftpNavigation(session, visible);
  const fileConnectionLost =
    loadError?.kind === "external" && loadError.code === "ssh:disconnected";
  const rsync = useRsyncIntegration({ sessionId });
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
    columns: liquid
      ? sftpColumns.map((column) =>
          column.id === "actions"
            ? { ...column, maxSize: 9 * rootSize }
            : column,
        )
      : sftpColumns,
    features: sftpFeatures,
    columnResizeMode: "onChange",
    state: {
      columnSizing,
    },
    onColumnSizingChange: setColumnSizing,
    enableColumnResizing: true,
  });
  const rows = table.getRowModel().rows;
  // 工作区不足 44rem 时，日期和大小在文件名下另占一行。
  const rowRem = touchDensity ? 4.25 : stacked ? 3.875 : 3.5;
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => listScroller,
    // display:none 的保活视图继续沿用有效行高，零尺寸观察不能压缩目录总高度。
    useCachedMeasurements: liquid && !visible,
    useAnimationFrameWithResizeObserver: liquid,
    estimateSize: () =>
      liquid
        ? Math.round(rowRem * rootSize + 1)
        : touchDensity
          ? SFTP_ROW_HEIGHT_TOUCH
          : SFTP_ROW_HEIGHT,
    overscan: 12,
    scrollMargin,
  });
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowVirtualizer, rowRem, liquid, rootSize]);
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
    const element = listScroller;
    if (!element) return;
    userResizedColumnsRef.current = false;

    const fitColumns = () => {
      const width = element.clientWidth;
      if (width <= 0) return;
      setStacked(liquid && width < 44 * rootSize);
      if (userResizedColumnsRef.current) return;
      const next = computeInitialSftpColumnSizing(
        liquid ? width - 1.5 * rootSize - 2 : width,
        liquid ? rootSize / 16 : undefined,
      );
      setColumnSizing((current) =>
        sameColumnSizing(current, next) ? current : next,
      );
    };

    fitColumns();
    const observer = new ResizeObserver(fitColumns);
    observer.observe(element);
    return () => observer.disconnect();
  }, [sessionId, listScroller, liquid, rootSize]);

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
  const totalCount = entries.length;
  const visibleCount = sortedEntries.length;

  const listHeader = (
    <div
      data-ssh-pane-pinned={liquid ? undefined : ""}
      data-ssh-pane-fixed={liquid ? "" : undefined}
      data-ssh-sftp-header=""
      style={liquid ? listColumnStyle : undefined}
      className="border-border bg-background text-muted-foreground sticky top-0 z-10 hidden grid-cols-(--sftp-list-columns) border-b px-3 text-xs font-medium md:grid"
    >
      {headerGroup.headers.map((header) => {
        const id = header.column.id;
        const sortable = id !== "actions";
        return (
          <SftpHeaderCell
            key={header.id}
            hidden={compact && (id === "mtime" || id === "type")}
            label={sftpColumnLabel(id)}
            sortKey={sortable ? (id as SortKey) : undefined}
            sort={sort}
            alignEnd={id === "actions" || id === "size"}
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
  );

  return (
    <div
      ref={scrollRef}
      data-ssh-scroll-pane=""
      data-ssh-sftp=""
      className="workbench-pane bg-background flex h-full flex-col"
    >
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
        trailingPrefix={rsync.warningTrigger}
      />

      <div data-ssh-pane-fixed="">{rsync.notice}</div>

      {busy ? (
        <div
          data-ssh-pane-fixed=""
          className="border-border/70 bg-muted/40 text-muted-foreground flex items-center gap-2 border-b px-3 py-1.5 text-xs"
        >
          <RefreshCw className="size-3 shrink-0 motion-safe:animate-spin" />
          <span className="text-foreground min-w-0 truncate">{busy}</span>
        </div>
      ) : null}

      {loadError ? (
        <div
          data-ssh-pane-fixed=""
          className="border-border/70 shrink-0 border-b px-3 py-2"
        >
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={() => void retryLoad()}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {fileConnectionLost ? t`服务已断开` : describeError(loadError, t)}
          </InlineErrorBanner>
        </div>
      ) : null}

      {liquid && sortedEntries.length > 0 ? listHeader : null}

      <div
        ref={setListScroller}
        data-ssh-pane-scroller=""
        className="app-scroll-safe-end relative min-h-0 flex-1 overflow-y-auto"
      >
        {loading && entries.length > 0 ? (
          <div
            role="status"
            aria-label={loadingLabel(loadingAction)}
            className="bg-primary/70 pointer-events-none sticky top-0 z-20 -mb-0.5 h-0.5 w-full motion-safe:animate-pulse"
          />
        ) : null}
        {loading && entries.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <StateView kind="loading" title={<Trans>加载中…</Trans>} />
          </div>
        ) : !loading && !loadError && sortedEntries.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <StateView
              kind="empty"
              icon={<FolderOpen className="size-4" />}
              title={
                normalizedFilter ? (
                  <Trans>当前筛选无匹配文件</Trans>
                ) : (
                  <Trans>空目录</Trans>
                )
              }
              description={
                normalizedFilter ? (
                  <Trans>换个关键词试试</Trans>
                ) : (
                  <Trans>上传文件或新建文件夹</Trans>
                )
              }
              action={
                normalizedFilter ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => setFilter("")}
                  >
                    <Trans>清除筛选</Trans>
                  </Button>
                ) : cwd ? (
                  <>
                    <Button
                      variant="soft"
                      size="sm"
                      disabled={!!busy}
                      onClick={onUpload}
                    >
                      <Upload data-icon="inline-start" />
                      <Trans>上传文件</Trans>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!!busy}
                      onClick={() => setPrompt({ kind: "mkdir" })}
                    >
                      <FolderPlus data-icon="inline-start" />
                      <Trans>新建文件夹</Trans>
                    </Button>
                  </>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div
            key={cwd ?? "sftp-root"}
            data-ssh-sftp-records=""
            className={cn(
              "sftp-list-content transition-opacity duration-150 ease-out motion-reduce:transition-none",
              loading && !busy && "opacity-65",
            )}
            style={listColumnStyle}
          >
            {liquid ? null : listHeader}
            <div
              ref={virtualMargin.ref}
              className="relative"
              style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
            >
              <SftpActionsViewport scroller={listScroller} topInset={topInset}>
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
                        transform: `translateY(${virtualRow.start - scrollMargin}px)`,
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
              </SftpActionsViewport>
            </div>
          </div>
        )}
      </div>

      <footer
        data-ssh-pane-footer=""
        className="border-border/70 bg-canvas/35 text-muted-foreground hidden h-7 shrink-0 items-center justify-between gap-3 border-t px-3 text-[11px] tabular-nums md:flex"
      >
        <span className="truncate">
          {loading ? (
            loadingLabel(loadingAction)
          ) : normalizedFilter ? (
            <Trans>
              已筛选 {visibleCount} / {totalCount} 项
            </Trans>
          ) : (
            <Trans>共 {totalCount} 项</Trans>
          )}
        </span>
        <span className="truncate font-mono">{session.title}</span>
      </footer>
      <MaterialScrollEdges namespace="ssh-pane-scroll" bottom={!compact} />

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
            void c
              .run(resolution)
              .catch((e) => toast.error(describeError(e, t)));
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
