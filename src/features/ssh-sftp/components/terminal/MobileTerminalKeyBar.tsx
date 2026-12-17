import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import {
  focusTerminal,
  sendTerminalInput,
  setTerminalCtrlModifier,
} from "~/features/ssh-sftp/runtime/terminalRuntime";

interface KeyAction {
  id: string;
  label: ReactNode;
  ariaLabel: string;
  data: string;
}

/**
 * 移动端 / 触控设备 SSH 终端精简辅助键条：
 * 补齐手机系统软键盘缺失的 Esc / Tab / Ctrl / ^C / 方向键与常用路径符号，
 * 通过阻止 pointerdown 默认焦点转移保持系统软键盘不收起。
 */
export default function MobileTerminalKeyBar({
  sessionId,
}: {
  sessionId: string;
}) {
  const { t } = useLingui();
  const [ctrlActive, setCtrlActive] = useState(false);

  useEffect(() => {
    return setTerminalCtrlModifier(sessionId, ctrlActive, () => {
      setCtrlActive(false);
    });
  }, [sessionId, ctrlActive]);

  const keys: KeyAction[] = [
    { id: "esc", label: "Esc", ariaLabel: t`发送 Esc`, data: "\x1b" },
    { id: "tab", label: "Tab", ariaLabel: t`发送 Tab`, data: "\t" },
    { id: "ctrl-c", label: "^C", ariaLabel: t`发送 Ctrl+C`, data: "\x03" },
    {
      id: "up",
      label: <ArrowUp aria-hidden className="size-3.5" />,
      ariaLabel: t`方向键上`,
      data: "\x1b[A",
    },
    {
      id: "down",
      label: <ArrowDown aria-hidden className="size-3.5" />,
      ariaLabel: t`方向键下`,
      data: "\x1b[B",
    },
    {
      id: "left",
      label: <ArrowLeft aria-hidden className="size-3.5" />,
      ariaLabel: t`方向键左`,
      data: "\x1b[D",
    },
    {
      id: "right",
      label: <ArrowRight aria-hidden className="size-3.5" />,
      ariaLabel: t`方向键右`,
      data: "\x1b[C",
    },
    { id: "slash", label: "/", ariaLabel: "/", data: "/" },
    { id: "dash", label: "-", ariaLabel: "-", data: "-" },
    { id: "pipe", label: "|", ariaLabel: "|", data: "|" },
    { id: "tilde", label: "~", ariaLabel: "~", data: "~" },
    {
      id: "enter",
      label: <CornerDownLeft aria-hidden className="size-3.5" />,
      ariaLabel: t`发送回车`,
      data: "\r",
    },
  ];

  const keyClass =
    "border-border/80 bg-surface text-foreground active:bg-accent focus-visible:ring-ring inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-md border px-2.5 font-mono text-xs font-medium transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none";

  return (
    <div
      role="toolbar"
      aria-label={t`终端快捷按键`}
      className="border-border/80 bg-canvas/95 hidden shrink-0 items-center gap-1 overflow-x-auto border-t px-2 pt-1.5 pb-[max(0.375rem,var(--safe-bottom,0px))] select-none max-md:flex pointer-coarse:flex"
    >
      <button
        type="button"
        aria-pressed={ctrlActive}
        aria-label={t`切换 Ctrl 修饰键`}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => {
          setCtrlActive((active) => !active);
          focusTerminal(sessionId);
        }}
        className={cn(
          keyClass,
          ctrlActive &&
            "border-primary/50 bg-accent-soft text-primary font-semibold",
        )}
      >
        Ctrl
      </button>
      {keys.map((key) => (
        <button
          key={key.id}
          type="button"
          aria-label={key.ariaLabel}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            if (ctrlActive && key.data.length === 1) {
              const code = key.data.toUpperCase().charCodeAt(0);
              if (code >= 64 && code <= 95) {
                sendTerminalInput(sessionId, String.fromCharCode(code & 0x1f));
                setCtrlActive(false);
                focusTerminal(sessionId);
                return;
              }
            }
            sendTerminalInput(sessionId, key.data);
            focusTerminal(sessionId);
          }}
          className={keyClass}
        >
          {key.label}
        </button>
      ))}
    </div>
  );
}
