import { Trans, useLingui } from "@lingui/react/macro";
import { FileText, Search, Trash2, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";

import type { MusicLyrics, MusicLyricsCandidate, MusicTrack } from "~/bindings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Textarea } from "~/components/ui/textarea";
import {
  HairlineList,
  InlineErrorBanner,
  StateView,
  SurfacePanel,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";
import {
  musicLyricsDelete,
  musicLyricsSave,
  musicLyricsSearch,
} from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";

import { timestamp } from "../session";
import { parseLrc, previewLyricsLines, suggestLyricsQuery } from "./lrc";

const MAX_LRC_FILE_BYTES = 200 * 1024;

export default function LyricsMatchDialog({
  open,
  onOpenChange,
  track,
  trackKey,
  displayTitle,
  displayCreator,
  isCustomRenamed,
  currentLyrics,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: MusicTrack;
  trackKey: string;
  displayTitle: string;
  displayCreator: string;
  isCustomRenamed: boolean;
  currentLyrics: MusicLyrics | null;
}) {
  if (!open) return null;
  return (
    <LyricsMatchDialogContent
      key={trackKey}
      track={track}
      trackKey={trackKey}
      displayTitle={displayTitle}
      displayCreator={displayCreator}
      isCustomRenamed={isCustomRenamed}
      currentLyrics={currentLyrics}
      onOpenChange={onOpenChange}
    />
  );
}

function LyricsMatchDialogContent({
  track,
  trackKey,
  displayTitle,
  displayCreator,
  isCustomRenamed,
  currentLyrics,
  onOpenChange,
}: {
  track: MusicTrack;
  trackKey: string;
  displayTitle: string;
  displayCreator: string;
  isCustomRenamed: boolean;
  currentLyrics: MusicLyrics | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initial = suggestLyricsQuery(
    displayTitle,
    displayCreator,
    isCustomRenamed,
  );
  const [tab, setTab] = useState<"online" | "manual">("online");
  const [titleInput, setTitleInput] = useState(initial.title);
  const [artistInput, setArtistInput] = useState(initial.artist);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [candidates, setCandidates] = useState<MusicLyricsCandidate[]>([]);

  const existingText =
    currentLyrics?.syncedLyrics ?? currentLyrics?.plainLyrics ?? "";
  const [manualText, setManualText] = useState(existingText);
  const [manualError, setManualError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const hasBoundLyrics = Boolean(
    currentLyrics &&
    currentLyrics.source !== "none" &&
    (currentLyrics.syncedLyrics || currentLyrics.plainLyrics),
  );

  async function runSearch() {
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) {
      setTitleError(t`请输入歌曲名称`);
      return;
    }
    setTitleError(null);
    setSearchError(null);
    setSearching(true);
    try {
      const duration = track.durationSeconds > 0 ? track.durationSeconds : null;
      const results = await musicLyricsSearch(
        cleanTitle,
        artistInput.trim(),
        duration,
      );
      setCandidates(results);
      setSearched(true);
    } catch (error) {
      setSearchError(error);
    } finally {
      setSearching(false);
    }
  }

  async function bindCandidate(candidate: MusicLyricsCandidate) {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    const valid = queryScopeGuard(queryClient, "music");
    try {
      await musicLyricsSave({
        key: trackKey,
        syncedLyrics: candidate.syncedLyrics,
        plainLyrics: candidate.plainLyrics,
        source: candidate.source,
        matchedTitle: candidate.title,
        matchedArtist: candidate.artist,
        offsetMs: 0,
      });
      if (valid()) {
        void invalidateData(["music", "lyrics", trackKey]);
        void invalidateData(["about", "usage"]);
      }
      onOpenChange(false);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  async function handleLrcFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setManualError(null);
    if (file.size > MAX_LRC_FILE_BYTES) {
      setManualError(t`歌词文件不能超过 200 KB`);
      return;
    }
    try {
      const text = await file.text();
      setManualText(text);
    } catch {
      setManualError(t`读取歌词文件失败`);
    }
  }

  async function saveManual() {
    const trimmed = manualText.trim();
    if (!trimmed) {
      setManualError(t`请输入或导入歌词内容`);
      return;
    }
    setManualError(null);
    setSaving(true);
    setSaveError(null);
    const parsed = parseLrc(trimmed);
    const valid = queryScopeGuard(queryClient, "music");
    try {
      await musicLyricsSave({
        key: trackKey,
        syncedLyrics: parsed.synced ? trimmed : null,
        plainLyrics: parsed.synced ? null : trimmed,
        source: "manual",
        matchedTitle: displayTitle,
        matchedArtist: displayCreator,
        offsetMs: currentLyrics?.offsetMs ?? 0,
      });
      if (valid()) {
        void invalidateData(["music", "lyrics", trackKey]);
        void invalidateData(["about", "usage"]);
      }
      onOpenChange(false);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  async function clearBoundLyrics() {
    setSaving(true);
    setSaveError(null);
    const valid = queryScopeGuard(queryClient, "music");
    try {
      await musicLyricsDelete(trackKey);
      if (valid()) {
        void invalidateData(["music", "lyrics", trackKey]);
        void invalidateData(["about", "usage"]);
      }
      setConfirmClear(false);
      onOpenChange(false);
    } catch (error) {
      setSaveError(error);
      setConfirmClear(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogLayoutContent
          placement="responsive-page"
          className="md:h-[min(36rem,82dvh)] md:max-w-xl"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>匹配歌词</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          <DialogLayoutBody className="flex min-h-0 flex-col gap-3 overflow-hidden">
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(value as "online" | "manual")}
              className="shrink-0"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="online">
                  <Trans>在线搜索</Trans>
                </TabsTrigger>
                <TabsTrigger value="manual">
                  <Trans>本地 / 粘贴</Trans>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {tab === "online" ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
                {/* 固定单行紧凑搜索栏，将主体高度充分留给结果列表 */}
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void runSearch();
                  }}
                  className="flex shrink-0 flex-col gap-1.5"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 gap-2">
                      <label htmlFor="lyrics-search-title" className="sr-only">
                        <Trans>歌曲名称</Trans>
                      </label>
                      <Input
                        id="lyrics-search-title"
                        value={titleInput}
                        disabled={searching || saving}
                        placeholder={t`歌曲名称`}
                        className="min-w-0 flex-[1.3]"
                        onChange={(event) => {
                          setTitleInput(event.target.value);
                          if (titleError) setTitleError(null);
                        }}
                        aria-invalid={Boolean(titleError)}
                        aria-describedby={
                          titleError ? "lyrics-search-title-error" : undefined
                        }
                      />
                      <label htmlFor="lyrics-search-artist" className="sr-only">
                        <Trans>歌手</Trans>
                      </label>
                      <Input
                        id="lyrics-search-artist"
                        value={artistInput}
                        disabled={searching || saving}
                        placeholder={t`歌手（可选）`}
                        className="min-w-0 flex-1"
                        onChange={(event) => setArtistInput(event.target.value)}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="soft"
                      disabled={searching || saving}
                      className="shrink-0"
                    >
                      <Search data-icon="inline-start" aria-hidden />
                      {searching ? <Trans>搜索中…</Trans> : <Trans>搜索</Trans>}
                    </Button>
                  </div>
                  {titleError ? (
                    <FieldError id="lyrics-search-title-error">
                      {titleError}
                    </FieldError>
                  ) : null}
                </form>

                {/* 仅结果区域独立滚动，表单、标签和底栏始终固定 */}
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {searchError ? (
                    <InlineErrorBanner
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={searching}
                          onClick={() => void runSearch()}
                        >
                          <Trans>重试</Trans>
                        </Button>
                      }
                    >
                      {describeError(searchError, t)}
                    </InlineErrorBanner>
                  ) : searching ? (
                    <StateView
                      kind="loading"
                      className="flex-1"
                      title={<Trans>正在搜索歌词…</Trans>}
                    />
                  ) : candidates.length > 0 ? (
                    <SurfacePanel
                      variant="inset"
                      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1"
                    >
                      <HairlineList>
                        {candidates.map((candidate) => {
                          const snippet = previewLyricsLines(
                            candidate.syncedLyrics,
                            candidate.plainLyrics,
                          );
                          return (
                            <div
                              key={candidate.id}
                              className="flex min-w-0 items-center gap-3 px-1.5 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-medium">
                                    {candidate.title}
                                  </span>
                                  <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[11px]">
                                    {candidate.syncedLyrics ? (
                                      <Trans>逐行同步</Trans>
                                    ) : (
                                      <Trans>纯文本</Trans>
                                    )}
                                  </span>
                                </div>
                                <p className="text-muted-foreground mt-0.5 truncate text-xs tabular-nums">
                                  {candidate.artist}
                                  {candidate.album
                                    ? ` · ${candidate.album}`
                                    : ""}
                                  {candidate.durationSeconds
                                    ? ` · ${timestamp(candidate.durationSeconds)}`
                                    : ""}
                                </p>
                                {snippet ? (
                                  <p className="text-muted-foreground/80 mt-0.5 truncate text-xs">
                                    {snippet}
                                  </p>
                                ) : null}
                              </div>
                              <Button
                                type="button"
                                variant="soft"
                                size="xs"
                                disabled={saving}
                                onClick={() => void bindCandidate(candidate)}
                              >
                                <Trans>选用</Trans>
                              </Button>
                            </div>
                          );
                        })}
                      </HairlineList>
                    </SurfacePanel>
                  ) : searched ? (
                    <StateView
                      kind="empty"
                      className="flex-1"
                      icon={<FileText className="size-4" />}
                      title={<Trans>未找到匹配的歌词</Trans>}
                      description={
                        <Trans>
                          可调整歌名或歌手重搜，或切换到本地粘贴导入。
                        </Trans>
                      }
                    />
                  ) : (
                    <StateView
                      kind="empty"
                      className="flex-1"
                      icon={<Search className="size-4" />}
                      title={<Trans>搜索歌词</Trans>}
                      description={
                        <Trans>
                          输入歌名与歌手后点击搜索，从候选结果中选用即可。
                        </Trans>
                      }
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <span className="app-description">
                    <Trans>支持标准 .lrc 时间轴歌词或纯文本歌词。</Trans>
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".lrc,.txt,text/plain"
                    className="sr-only"
                    onChange={(event) => void handleLrcFile(event)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload data-icon="inline-start" aria-hidden />
                    <Trans>导入文件</Trans>
                  </Button>
                </div>
                <Field
                  data-invalid={Boolean(manualError) || undefined}
                  className="flex min-h-0 flex-1 flex-col"
                >
                  <FieldLabel htmlFor="lyrics-manual-text" className="sr-only">
                    <Trans>歌词内容</Trans>
                  </FieldLabel>
                  <Textarea
                    id="lyrics-manual-text"
                    value={manualText}
                    disabled={saving}
                    placeholder={t`[00:12.00] 粘贴或导入歌词内容…`}
                    className="min-h-40 flex-1 resize-none font-mono text-base md:text-xs"
                    onChange={(event) => {
                      setManualText(event.target.value);
                      if (manualError) setManualError(null);
                    }}
                    aria-invalid={Boolean(manualError)}
                    aria-describedby={
                      manualError ? "lyrics-manual-error" : undefined
                    }
                  />
                  {manualError ? (
                    <FieldError id="lyrics-manual-error">
                      {manualError}
                    </FieldError>
                  ) : null}
                </Field>
              </div>
            )}

            {saveError ? (
              <div className="shrink-0">
                <InlineErrorBanner>
                  {describeError(saveError, t)}
                </InlineErrorBanner>
              </div>
            ) : null}
          </DialogLayoutBody>
          <DialogLayoutFooter className="items-center">
            {hasBoundLyrics ? (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                className="text-muted-foreground hover:text-destructive md:mr-auto"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 data-icon="inline-start" aria-hidden />
                <Trans>清除歌词</Trans>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              <Trans>关闭</Trans>
            </Button>
            {tab === "manual" ? (
              <Button
                type="button"
                variant="soft"
                disabled={saving}
                onClick={() => void saveManual()}
              >
                {saving ? <Trans>保存中…</Trans> : <Trans>保存歌词</Trans>}
              </Button>
            ) : null}
          </DialogLayoutFooter>
        </DialogLayoutContent>
      </Dialog>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>清除当前歌曲歌词？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>将移除已绑定或导入的本地歌词，后续可随时重新匹配。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={saving}
              onClick={(event) => {
                event.preventDefault();
                void clearBoundLyrics();
              }}
            >
              <Trans>确认清除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
