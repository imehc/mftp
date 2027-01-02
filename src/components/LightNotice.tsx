import "./workbench/notice-material.css";

import { cn } from "cn";
import { type ReactNode, useEffect, useState } from "react";

export interface LightNoticeMessage {
  id: string;
  message: ReactNode;
  tone?: "error";
}

/** 局部轻提示：父容器提供定位，不占布局、不拦截点击，每次新消息独立计时。 */
export function LightNotice({
  notice,
  duration = 3000,
  className,
  inline = false,
  visible: controlledVisible,
}: {
  notice: LightNoticeMessage | null;
  duration?: number;
  className?: string;
  inline?: boolean;
  /** 回放按自身时钟控制显隐，暂停时不运行自动关闭计时器。 */
  visible?: boolean;
}) {
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const id = notice?.id;
  const controlled = controlledVisible !== undefined;
  const visible = controlledVisible ?? Boolean(notice && dismissedId !== id);
  useEffect(() => {
    if (!id || controlled) return;
    const timer = window.setTimeout(() => setDismissedId(id), duration);
    const hide = window.setTimeout(() => setHiddenId(id), duration + 150);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(hide);
    };
  }, [id, duration, controlled]);
  if (!notice || (!controlled && hiddenId === id)) return null;
  return (
    <div
      data-slot="light-notice"
      role={notice.tone === "error" ? "alert" : "status"}
      aria-atomic="true"
      className={cn(
        "pointer-events-none flex max-w-full min-w-0 justify-center",
        inline ? "relative" : "absolute inset-x-3 top-3 z-10",
        className,
      )}
    >
      <span
        data-tone={notice.tone ?? "info"}
        aria-hidden={!visible}
        className={cn(
          "bg-popover/95 max-w-full rounded-lg border px-3 py-1.5 text-center text-xs leading-relaxed font-medium wrap-anywhere shadow-md backdrop-blur-md transition-[opacity,transform] duration-150 ease-(--ease-ui-out) motion-reduce:transform-none motion-reduce:transition-none",
          notice.tone === "error"
            ? "border-destructive/35 text-destructive"
            : "border-border/80 text-popover-foreground",
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "-translate-y-1 scale-[0.97] opacity-0",
        )}
      >
        {notice?.message}
      </span>
    </div>
  );
}

/** 同时出现的短提示共用一个定位层，最多两条，不互相覆盖。 */
export function LightNoticeStack({
  notices,
  visible,
}: {
  notices: (LightNoticeMessage | null | undefined)[];
  visible?: boolean;
}) {
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
      {notices
        .filter((notice): notice is LightNoticeMessage => Boolean(notice))
        .slice(-2)
        .map((notice) => (
          <LightNotice
            key={notice.id}
            notice={notice}
            visible={visible}
            inline
          />
        ))}
    </div>
  );
}
