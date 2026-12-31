import { Trans, useLingui } from "@lingui/react/macro";
import type { PhysicalPosition } from "@tauri-apps/api/dpi";
import { cn } from "cn";
import { Upload } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { describeError } from "~/lib/errors";
import { createSubscription } from "~/lib/event-subscription";
import { listenNativeFileDrop } from "~/lib/events";
import {
  isTauriRuntime,
  type NativeFilePickOptions,
  pickFileNative,
  readFileNative,
} from "~/lib/files";
import { isMobilePlatform } from "~/lib/platform";

import { useMediaLiquid } from "../media-liquid";

// 移动产物在构建时裁掉拖放实现，开发浏览器再按实际平台限制。
const fileDropBuild =
  typeof __MFTP_PLATFORM__ === "undefined" ||
  (__MFTP_PLATFORM__ !== "android" && __MFTP_PLATFORM__ !== "ios");

interface CompressDropzoneProps {
  inputRef: RefObject<HTMLInputElement | null>;
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => void;
  icon: ReactNode;
  title: ReactNode;
  description: ReactNode;
  footer?: ReactNode;
  preview?: ReactNode;
  onClear?: () => void;
  pickLabel?: ReactNode;
  /**
   * 桌面端 Tauri 原生对话框的后缀过滤，因为 WebView 不强制
   * accept 属性。浏览器 / 移动端保留隐藏 input 作为兜底。
   */
  nativeFilter?: NativeFilePickOptions;
}

export function CompressDropzone({
  inputRef,
  accept,
  disabled,
  onFile,
  icon,
  title,
  description,
  footer,
  preview,
  onClear,
  pickLabel,
  nativeFilter,
}: CompressDropzoneProps) {
  const { t } = useLingui();
  const liquid = useMediaLiquid();
  const dropzoneRef = useRef<HTMLElement>(null);
  const fileRequestRef = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const desktopDrop = fileDropBuild && !isMobilePlatform();
  const nativeDrop = desktopDrop && isTauriRuntime();
  const isDisabled = useEffectEvent(() => Boolean(disabled));
  const receiveFile = useEffectEvent((file: File) => {
    if (!disabled) onFile(file);
  });
  const reportError = useEffectEvent((error: unknown) => {
    toast.error(describeError(error, t));
  });

  useEffect(() => {
    if (!fileDropBuild || !nativeDrop) return;
    let active = true;

    function isAvailable() {
      const zone = dropzoneRef.current;
      // 已访问的媒体模式会保留挂载；隐藏模式不能接收文件或晚到的读取结果。
      return active && !isDisabled() && zone && !zone.closest("[hidden]");
    }

    function isDropTarget(position: PhysicalPosition) {
      if (!isAvailable()) return false;
      // Tauri 坐标是 WebView 内的物理像素，DOM 命中测试使用 CSS 像素。
      const target = document.elementFromPoint(
        position.x / window.devicePixelRatio,
        position.y / window.devicePixelRatio,
      );
      return target !== null && dropzoneRef.current?.contains(target);
    }

    const subscription = createSubscription(
      () =>
        listenNativeFileDrop(
          (paths, position) => {
            const path = paths[0];
            if (!path || !isDropTarget(position)) return;
            const current = ++fileRequestRef.current;
            void readFileNative(path).then(
              (file) => {
                if (current === fileRequestRef.current && isAvailable())
                  receiveFile(file);
              },
              (error: unknown) => {
                if (current === fileRequestRef.current && isAvailable())
                  reportError(error);
              },
            );
          },
          (hovering, position) => {
            if (active)
              setDragOver(
                Boolean(hovering && position && isDropTarget(position)),
              );
          },
        ),
      { onError: reportError },
    );
    return () => {
      active = false;
      subscription.dispose();
    };
  }, [nativeDrop]);

  async function onPick() {
    const current = ++fileRequestRef.current;
    if (nativeFilter) {
      try {
        const picked = await pickFileNative(nativeFilter);
        if (current !== fileRequestRef.current || !dropzoneRef.current) return;
        if (picked === false) return;
        if (picked) {
          onFile(picked);
          return;
        }
      } catch (error) {
        if (current === fileRequestRef.current && dropzoneRef.current)
          toast.error(describeError(error, t));
        return;
      }
    }
    inputRef.current?.click();
  }

  return (
    <section
      ref={dropzoneRef}
      data-media-source={preview ? "preview" : "empty"}
      data-drag-over={dragOver || undefined}
      className={cn(
        "rounded-xl border transition-colors",
        preview
          ? "bg-card overflow-hidden"
          : "bg-canvas/45 md:col-span-2 md:border-dashed",
        dragOver ? "border-primary bg-accent-soft/60" : "border-border",
      )}
      onDragOver={
        desktopDrop
          ? (event) => {
              event.preventDefault();
              if (!nativeDrop && !disabled) setDragOver(true);
            }
          : undefined
      }
      onDragLeave={desktopDrop ? () => setDragOver(false) : undefined}
      onDrop={
        desktopDrop
          ? (event) => {
              event.preventDefault();
              setDragOver(false);
              if (nativeDrop || disabled) return;
              const dropped = event.dataTransfer.files?.[0];
              if (dropped) {
                fileRequestRef.current += 1;
                onFile(dropped);
              }
            }
          : undefined
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.files?.[0];
          if (next) {
            fileRequestRef.current += 1;
            onFile(next);
          }
        }}
      />
      {preview ? (
        <div className="flex min-w-0 flex-col">
          <div className="border-border/70 flex items-center justify-between gap-2 border-b px-3.5 py-2.5">
            <h2 className="text-muted-foreground text-xs font-medium tracking-wide">
              <Trans>源文件</Trans>
            </h2>
            <ActionGroup
              aria-label={t`源文件`}
              material={liquid}
              className="gap-1"
            >
              <ActionGroupItem
                size="xs"
                disabled={disabled}
                onClick={() => void onPick()}
              >
                <Trans>更换</Trans>
              </ActionGroupItem>
              <ActionGroupItem
                size="xs"
                disabled={disabled}
                onClick={() => {
                  fileRequestRef.current += 1;
                  onClear?.();
                }}
              >
                <Trans>清空</Trans>
              </ActionGroupItem>
            </ActionGroup>
          </div>
          <div className="bg-canvas/55 flex h-44 items-center justify-center overflow-hidden p-3 md:h-64">
            {preview}
          </div>
          {footer ? (
            <div className="border-border/70 border-t px-3.5 py-2.5">
              {footer}
            </div>
          ) : null}
        </div>
      ) : desktopDrop ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void onPick()}
          className="hover:bg-accent/40 focus-visible:ring-ring/50 flex min-h-72 w-full cursor-pointer flex-col items-center justify-center gap-3.5 rounded-xl px-6 py-10 text-center transition-colors outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="bg-primary/10 text-primary flex size-11 items-center justify-center rounded-xl">
            {icon}
          </span>
          <span className="flex max-w-sm flex-col gap-1">
            <span className="text-foreground text-sm font-medium">
              <Trans>拖放文件到此处或选择文件</Trans>
            </span>
            <span className="app-description">{description}</span>
          </span>
        </button>
      ) : (
        <div className="flex min-h-72 flex-col items-center justify-center gap-3.5 px-6 py-10 text-center">
          <span className="bg-primary/10 text-primary flex size-11 items-center justify-center rounded-xl">
            {icon}
          </span>
          <div className="flex max-w-sm flex-col gap-1">
            <p className="text-sm font-medium">{title}</p>
            <p className="app-description">{description}</p>
          </div>
          <Button
            variant="soft"
            size="sm"
            className="mt-0.5 max-md:w-full"
            onClick={() => void onPick()}
            disabled={disabled}
          >
            <Upload data-icon="inline-start" />
            {pickLabel ?? <Trans>选择文件</Trans>}
          </Button>
        </div>
      )}
    </section>
  );
}
