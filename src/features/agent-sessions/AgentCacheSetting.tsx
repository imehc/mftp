import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { HardDrive } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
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
import { InlineErrorBanner } from "~/components/workbench";
import SettingsControl from "~/features/settings/SettingsControl";
import { describeError, toIpcError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { agentSessionsClearCache } from "~/lib/ipc";
import { isMacosPlatform } from "~/lib/platform";
import { clearQueryData, invalidateData } from "~/lib/query-client";

interface Props {
  bytes: number | null;
  disabled?: boolean;
  onCleared?: () => void;
}

export default function AgentCacheSetting({
  bytes,
  disabled = false,
  onCleared,
}: Props) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof toIpcError> | null>(
    null,
  );
  if (!isMacosPlatform()) return null;

  async function clearCache() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await agentSessionsClearCache();
      clearQueryData(["agent-sessions"], client);
      void invalidateData(["about"]);
      onCleared?.();
      setOpen(false);
      toast.success(t`Agent 会话缓存已清理`);
    } catch (cause) {
      setError(toIpcError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsControl
        id="settings-agent-cache"
        icon={HardDrive}
        title={t`Agent 会话缓存`}
        description={
          <span className="tabular-nums">
            {bytes === null ? "—" : formatBytes(bytes)}
          </span>
        }
        compact
      >
        <Button
          ref={triggerRef}
          id="settings-agent-cache"
          variant={liquid ? "outline" : "ghost"}
          size="xs"
          aria-describedby="settings-agent-cache-description"
          disabled={disabled || busy || !bytes}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          <Trans>清理</Trans>
        </Button>
      </SettingsControl>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <AlertDialogContent
          data-about-cleanup-dialog=""
          className="md:max-w-md"
          onCloseAutoFocus={(event) => {
            if (liquid && triggerRef.current?.isConnected) {
              event.preventDefault();
              triggerRef.current.focus();
            }
          }}
        >
          <div data-about-cleanup-body="" className="contents">
            <AlertDialogHeader>
              <AlertDialogTitle>
                <Trans>清理 Agent 会话缓存？</Trans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <Trans>
                  仅清除本地索引与摘要，保留所有原始会话。下次打开时会重新建立索引。
                </Trans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span>
                <Trans>清理范围</Trans>
              </span>
              <span className="tabular-nums">
                {t`Agent 会话缓存`} ·{" "}
                {bytes === null ? "—" : formatBytes(bytes)}
              </span>
            </div>
            {error && (
              <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void clearCache();
              }}
            >
              {busy ? <Trans>正在清理…</Trans> : <Trans>确认清理</Trans>}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
