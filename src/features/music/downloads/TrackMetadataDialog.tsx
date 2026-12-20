import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ImagePlus, RotateCcw, Sparkles } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";

import type { MusicArtworkCandidate, MusicDownload } from "~/bindings";
import { AnimatedHeight } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import {
  musicArtworkSearch,
  musicDownloadUpdateMetadata,
  musicLyricsAutoMatch,
} from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { invalidateLyrics } from "../queries";
import { trackKey } from "../session";
import MusicArtwork from "../tracks/MusicArtwork";
import { invalidateCustomArtwork } from "./custom-artwork";
import { validateDownloadName } from "./download-store";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const AUTO_COVER_DEBOUNCE_MS = 550;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () =>
      reject(reader.error ?? new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

/** 已下载歌曲信息编辑弹窗：支持修改歌名、歌手、自动匹配官方封面或上传本地封面，保存后静默匹配歌词。 */
export default function TrackMetadataDialog({
  download,
  onOpenChange,
}: {
  download: MusicDownload | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!download} onOpenChange={onOpenChange}>
      <DialogLayoutContent
        placement="responsive-sheet"
        className="md:max-w-md"
        showCloseButton={false}
        aria-describedby={undefined}
      >
        {download ? (
          <TrackMetadataDialogForm
            key={`${trackKey(download.track)}:${download.updatedAt}`}
            download={download}
            onOpenChange={onOpenChange}
          />
        ) : null}
      </DialogLayoutContent>
    </Dialog>
  );
}

function TrackMetadataDialogForm({
  download,
  onOpenChange,
}: {
  download: MusicDownload;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const [mobileTab, setMobileTab] = useState<"info" | "cover">("info");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchSeqRef = useRef(0);
  const key = trackKey(download.track);
  const [title, setTitle] = useState(download.displayName);
  const [creator, setCreator] = useState(download.customCreator ?? "");
  const [pendingArtwork, setPendingArtwork] = useState<string | null>(null);
  const [selectedArtworkUrl, setSelectedArtworkUrl] = useState<string | null>(
    null,
  );
  const [artworkTouched, setArtworkTouched] = useState(false);
  const [clearArtwork, setClearArtwork] = useState(false);
  const [candidates, setCandidates] = useState<MusicArtworkCandidate[]>([]);
  const [matchingCover, setMatchingCover] = useState(false);
  const [coverEmptyHint, setCoverEmptyHint] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  const hasVisibleCustomArtwork =
    pendingArtwork !== null ||
    selectedArtworkUrl !== null ||
    (download.hasCustomArtwork && !clearArtwork);

  const trimmedTitle = title.trim();
  const trimmedCreator = creator.trim();
  const fieldsChanged =
    trimmedTitle !== download.displayName ||
    trimmedCreator !== (download.customCreator ?? "");

  async function searchArtwork(searchTitle: string, searchArtist: string) {
    const cleanTitle = searchTitle.trim();
    if (!cleanTitle) return;
    const seq = ++searchSeqRef.current;
    setMatchingCover(true);
    setCoverEmptyHint(false);
    setArtworkError(null);
    try {
      const results = await musicArtworkSearch(cleanTitle, searchArtist.trim());
      if (seq !== searchSeqRef.current) return;
      setCandidates(results);
      if (results.length === 0) {
        setCoverEmptyHint(true);
      } else {
        setSelectedArtworkUrl(results[0].artworkUrl);
        setPendingArtwork(null);
        setClearArtwork(false);
      }
    } catch (error) {
      if (seq === searchSeqRef.current) {
        setCandidates([]);
        setArtworkError(describeError(error, t));
      }
    } finally {
      if (seq === searchSeqRef.current) setMatchingCover(false);
    }
  }

  // 用户填写/修改歌名或歌手后防抖自动匹配封面；尚未手动上传或清除封面时自动应用最佳封面。
  useEffect(() => {
    if (!fieldsChanged || !trimmedTitle) return;
    const timer = window.setTimeout(() => {
      const shouldAutoSelect = !download.hasCustomArtwork && !artworkTouched;
      const seq = ++searchSeqRef.current;
      setMatchingCover(true);
      setCoverEmptyHint(false);
      setArtworkError(null);
      void musicArtworkSearch(trimmedTitle, trimmedCreator)
        .then((results) => {
          if (seq !== searchSeqRef.current) return;
          setCandidates(results);
          if (shouldAutoSelect && results.length > 0) {
            setSelectedArtworkUrl(results[0].artworkUrl);
            setPendingArtwork(null);
            setClearArtwork(false);
          }
        })
        .catch(() => {
          if (seq === searchSeqRef.current) setCandidates([]);
        })
        .finally(() => {
          if (seq === searchSeqRef.current) setMatchingCover(false);
        });
    }, AUTO_COVER_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    artworkTouched,
    download.hasCustomArtwork,
    fieldsChanged,
    trimmedCreator,
    trimmedTitle,
  ]);

  function validateTitleValue(value: string): string | null {
    const issue = validateDownloadName(value);
    if (issue === "empty") return t`歌曲名称不能为空`;
    if (issue === "tooLong") {
      return t({
        message: "歌曲名称最多 120 个字符",
        comment: "重命名已下载歌曲时的长度上限校验提示",
      });
    }
    if (issue === "invalidChars") {
      return t({
        message: "歌曲名称不能包含 / 或 \\",
        comment: "重命名已下载歌曲时的非法字符校验提示",
      });
    }
    return null;
  }

  function validateCreatorValue(value: string): string | null {
    if (!value.trim()) return null;
    const issue = validateDownloadName(value);
    if (issue === "tooLong") return t`歌手名称最多 120 个字符`;
    if (issue === "invalidChars") return t`歌手名称不能包含 / 或 \\`;
    return null;
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setArtworkError(null);
    if (!file.type.startsWith("image/")) {
      setArtworkError(t`请选择 PNG、JPG 或 WebP 图片`);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setArtworkError(t`封面图片不能超过 5 MB`);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setPendingArtwork(dataUrl);
      setSelectedArtworkUrl(null);
      setClearArtwork(false);
      setArtworkTouched(true);
    } catch {
      setArtworkError(t`读取封面图片失败`);
    }
  }

  async function handleSubmit() {
    const nextTitleErr = validateTitleValue(title);
    const nextCreatorErr = validateCreatorValue(creator);
    setTitleError(nextTitleErr);
    setCreatorError(nextCreatorErr);
    if (nextTitleErr || nextCreatorErr || saving) return;

    const nameOrCreatorChanged =
      trimmedTitle !== download.displayName ||
      trimmedCreator !== (download.customCreator ?? "");

    setSaving(true);
    setSubmitError(null);
    const valid = queryScopeGuard(queryClient, "music");
    try {
      const updated = await musicDownloadUpdateMetadata({
        key,
        displayName: trimmedTitle,
        creator: trimmedCreator,
        artworkBase64: pendingArtwork,
        artworkUrl: pendingArtwork ? null : selectedArtworkUrl,
        clearArtwork,
      });
      invalidateCustomArtwork(key);
      if (valid()) {
        void invalidateData(["music"]);
        void invalidateData(["about", "usage"]);
      }
      onOpenChange(false);

      // 仅对已下载且整理过歌名/歌手的歌曲在后台静默自动匹配歌词，不阻塞弹窗关闭。
      if (nameOrCreatorChanged && updated.isCustomRenamed) {
        const artistForMatch = updated.customCreator ?? updated.track.creator;
        const duration =
          updated.track.durationSeconds > 0
            ? updated.track.durationSeconds
            : null;
        void musicLyricsAutoMatch(
          key,
          updated.displayName,
          artistForMatch,
          duration,
        )
          .then(() => {
            if (valid()) void invalidateLyrics(key);
          })
          .catch(() => {});
      }
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSaving(false);
    }
  }

  const previewImageSrc = pendingArtwork ?? selectedArtworkUrl;
  const selectedCandidate = !pendingArtwork
    ? candidates.find((item) => item.artworkUrl === selectedArtworkUrl)
    : undefined;

  return (
    <>
      <DialogLayoutHeader showCloseButton>
        <DialogTitle>
          <Trans>编辑歌曲信息</Trans>
        </DialogTitle>
      </DialogLayoutHeader>
      <DialogLayoutBody>
        {!desktop ? (
          <Tabs
            value={mobileTab}
            onValueChange={(value) => {
              if (value === "info" || value === "cover") setMobileTab(value);
            }}
            className="mb-3 gap-0"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="info">
                <Trans>基本信息</Trans>
              </TabsTrigger>
              <TabsTrigger value="cover">
                <Trans>封面</Trans>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
        <form
          id="music-metadata-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !desktop &&
              mobileTab === "cover" &&
              (validateTitleValue(title) || validateCreatorValue(creator))
            ) {
              setMobileTab("info");
            }
            void handleSubmit();
          }}
        >
          <AnimatedHeight
            transitionKey={desktop ? "desktop" : mobileTab}
            innerClassName={cn("flex flex-col gap-4", !desktop && "min-h-56")}
          >
            {/* 封面预览、自动匹配候选与本地更换 */}
            <Field
              hidden={!desktop && mobileTab !== "cover"}
              data-invalid={Boolean(artworkError) || undefined}
            >
              <FieldLabel>
                <Trans>封面</Trans>
              </FieldLabel>
              <div className="flex items-center gap-3.5">
                <div className="relative size-16 shrink-0">
                  {previewImageSrc ? (
                    <img
                      src={previewImageSrc}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="ring-border/60 aspect-square size-full rounded-lg object-cover ring-1 ring-inset"
                    />
                  ) : (
                    <MusicArtwork
                      url={download.track.artworkUrl}
                      customKey={key}
                      hasCustomArtwork={
                        download.hasCustomArtwork && !clearArtwork
                      }
                      customRevision={download.updatedAt}
                    />
                  )}
                  {matchingCover ? (
                    <span className="bg-background/75 absolute inset-0 flex items-center justify-center rounded-lg">
                      <Spinner className="size-4" />
                    </span>
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(event) => void handleFileChange(event)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving || matchingCover || !trimmedTitle}
                    onClick={() =>
                      void searchArtwork(trimmedTitle, trimmedCreator)
                    }
                  >
                    <Sparkles data-icon="inline-start" aria-hidden />
                    <Trans>匹配封面</Trans>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={saving}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus data-icon="inline-start" aria-hidden />
                    <Trans>本地上传</Trans>
                  </Button>
                  {hasVisibleCustomArtwork ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      onClick={() => {
                        setPendingArtwork(null);
                        setSelectedArtworkUrl(null);
                        setClearArtwork(true);
                        setArtworkTouched(true);
                        setArtworkError(null);
                      }}
                    >
                      <RotateCcw data-icon="inline-start" aria-hidden />
                      <Trans>恢复默认</Trans>
                    </Button>
                  ) : null}
                </div>
              </div>

              {candidates.length > 0 ? (
                <div className="flex flex-col gap-1 pt-1">
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    {candidates.map((candidate) => {
                      const candidateTitle = candidate.album ?? candidate.title;
                      const active =
                        !pendingArtwork &&
                        selectedArtworkUrl === candidate.artworkUrl;
                      return (
                        <button
                          key={candidate.id}
                          type="button"
                          disabled={saving}
                          title={`${candidateTitle} · ${candidate.artist}`}
                          aria-label={t`选用封面：${candidateTitle}`}
                          aria-pressed={active}
                          onClick={() => {
                            setPendingArtwork(null);
                            setSelectedArtworkUrl(candidate.artworkUrl);
                            setClearArtwork(false);
                            setArtworkTouched(true);
                            setArtworkError(null);
                          }}
                          className={cn(
                            "focus-visible:ring-ring relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-lg border transition-all outline-none focus-visible:ring-2 motion-reduce:transition-none",
                            active
                              ? "border-primary ring-primary/40 ring-2"
                              : "border-border/75 opacity-80 hover:opacity-100",
                          )}
                        >
                          <img
                            src={candidate.previewUrl}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="size-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                  {selectedCandidate ? (
                    <p className="text-muted-foreground truncate text-xs">
                      {selectedCandidate.album ?? selectedCandidate.title}
                      {selectedCandidate.artist
                        ? ` · ${selectedCandidate.artist}`
                        : ""}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {artworkError ? (
                <FieldError id="music-artwork-error">{artworkError}</FieldError>
              ) : coverEmptyHint ? (
                <FieldDescription>
                  <Trans>
                    未找到匹配封面，可调整歌名或歌手重试，或直接本地上传。
                  </Trans>
                </FieldDescription>
              ) : (
                <FieldDescription>
                  <Trans>
                    修改歌名与歌手后会自动匹配封面，也可上传本地图片。
                  </Trans>
                </FieldDescription>
              )}
            </Field>

            <FieldGroup
              density="compact"
              hidden={!desktop && mobileTab !== "info"}
            >
              <Field data-invalid={Boolean(titleError) || undefined}>
                <FieldLabel htmlFor="music-meta-title">
                  <Trans>歌曲名称</Trans>
                </FieldLabel>
                <Input
                  id="music-meta-title"
                  value={title}
                  disabled={saving}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    if (titleError)
                      setTitleError(validateTitleValue(event.target.value));
                  }}
                  aria-invalid={Boolean(titleError)}
                  aria-describedby={
                    titleError ? "music-meta-title-error" : undefined
                  }
                />
                {titleError ? (
                  <FieldError id="music-meta-title-error">
                    {titleError}
                  </FieldError>
                ) : null}
              </Field>

              <Field data-invalid={Boolean(creatorError) || undefined}>
                <FieldLabel htmlFor="music-meta-creator">
                  <Trans>歌手</Trans>
                </FieldLabel>
                <Input
                  id="music-meta-creator"
                  value={creator}
                  disabled={saving}
                  placeholder={download.track.creator}
                  onChange={(event) => {
                    setCreator(event.target.value);
                    if (creatorError)
                      setCreatorError(validateCreatorValue(event.target.value));
                  }}
                  aria-invalid={Boolean(creatorError)}
                  aria-describedby={
                    creatorError ? "music-meta-creator-error" : undefined
                  }
                />
                {creatorError ? (
                  <FieldError id="music-meta-creator-error">
                    {creatorError}
                  </FieldError>
                ) : (
                  <FieldDescription>
                    <Trans>
                      留空使用默认来源名称，修改后将自动尝试匹配歌词。
                    </Trans>
                  </FieldDescription>
                )}
              </Field>
            </FieldGroup>

            {submitError ? (
              <InlineErrorBanner>
                {describeError(submitError, t)}
              </InlineErrorBanner>
            ) : null}
          </AnimatedHeight>
        </form>
      </DialogLayoutBody>
      <DialogLayoutFooter>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => onOpenChange(false)}
        >
          <Trans>取消</Trans>
        </Button>
        <Button
          type="submit"
          form="music-metadata-form"
          variant="soft"
          disabled={saving}
        >
          {saving ? <Trans>保存中…</Trans> : <Trans>保存</Trans>}
        </Button>
      </DialogLayoutFooter>
    </>
  );
}
