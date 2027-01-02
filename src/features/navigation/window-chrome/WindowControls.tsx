import { useLingui } from "@lingui/react/macro";
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { describeError } from "~/lib/errors";

import {
  observeWindowMaximized,
  runWindowAction,
  type WindowAction,
} from "./desktop-window";

export function WindowControls() {
  const { t } = useLingui();
  const [maximized, setMaximized] = useState(false);
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const unlisten = observeWindowMaximized(setMaximized, (error) =>
      toast.error(describeError(error, t)),
    );
    return () => {
      mounted.current = false;
      unlisten();
    };
  }, [t]);

  async function execute(action: WindowAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      await runWindowAction(action);
    } catch (error) {
      if (mounted.current) toast.error(describeError(error, t));
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }

  const maximizeLabel = maximized ? t`还原窗口` : t`最大化窗口`;
  return (
    <div
      data-slot="window-controls"
      data-tauri-drag-region="false"
      role="group"
      aria-label={t`窗口控制`}
    >
      <button
        type="button"
        disabled={pending}
        aria-label={t`最小化窗口`}
        title={t`最小化窗口`}
        onClick={() => void execute("minimize")}
      >
        <Minus aria-hidden />
      </button>
      <button
        type="button"
        disabled={pending}
        aria-label={maximizeLabel}
        title={maximizeLabel}
        onClick={() => void execute("maximize")}
      >
        {maximized ? <Copy aria-hidden /> : <Square aria-hidden />}
      </button>
      <button
        type="button"
        data-window-close=""
        disabled={pending}
        aria-label={t`关闭窗口`}
        title={t`关闭窗口`}
        onClick={() => void execute("close")}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}
