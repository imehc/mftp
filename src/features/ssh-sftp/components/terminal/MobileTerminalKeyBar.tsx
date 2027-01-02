import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  KeyboardOff,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import {
  focusTerminal,
  sendTerminalInput,
  setTerminalCtrlModifier,
} from "~/features/ssh-sftp/runtime/terminalRuntime";
import { triggerHaptic } from "~/lib/haptics";

interface KeyAction {
  id: string;
  label: ReactNode;
  ariaLabel: string;
  data: string;
}

/**
 * 移动端 / 触控设备 SSH 终端精简辅助键条：
 * 补齐手机系统软键盘缺失的 Esc / Tab / Ctrl / ^C / ^D / ^L / 方向键与常用路径符号，
 * 保留自然横向滑动不阻断手势，且点按方向键/中断键不强行重新拉起已收起的软键盘。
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
    { id: "ctrl-d", label: "^D", ariaLabel: "Ctrl+D", data: "\x04" },
    { id: "ctrl-l", label: "^L", ariaLabel: "Ctrl+L", data: "\x0c" },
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
    "border-border/80 bg-surface text-foreground active:bg-accent focus-visible:ring-ring inline-flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border px-2.5 font-mono text-xs font-medium transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none";

  function dismissKeyboard() {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  return (
    <div
      data-ssh-terminal-keys=""
      role="toolbar"
      aria-label={t`终端快捷按键`}
      className="border-border/80 bg-canvas/95 hidden shrink-0 items-center border-t pt-1.5 pb-[max(0.5rem,var(--safe-bottom,0px))] select-none max-md:flex pointer-coarse:flex"
    >
      <div className="flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto px-2">
        <button
          type="button"
          aria-pressed={ctrlActive}
          aria-label={t`切换 Ctrl 修饰键`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            triggerHaptic("selection");
            const next = !ctrlActive;
            setCtrlActive(next);
            if (next) focusTerminal(sessionId);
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
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              triggerHaptic("selection");
              if (ctrlActive) {
                setCtrlActive(false);
                if (key.data.length === 1) {
                  const code = key.data.toUpperCase().charCodeAt(0);
                  if (code >= 64 && code <= 95) {
                    sendTerminalInput(
                      sessionId,
                      String.fromCharCode(code & 0x1f),
                    );
                    return;
                  }
                }
              }
              sendTerminalInput(sessionId, key.data);
            }}
            className={keyClass}
          >
            {key.label}
          </button>
        ))}
      </div>
      <div className="border-border/70 shrink-0 border-l px-2">
        <button
          type="button"
          aria-label={t`关闭`}
          title={t`关闭`}
          onClick={dismissKeyboard}
          className={cn(keyClass, "text-muted-foreground")}
        >
          <KeyboardOff aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}
