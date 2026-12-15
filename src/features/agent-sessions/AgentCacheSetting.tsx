import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { MessagesSquare } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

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
import { agentSessionsClearCache } from "~/lib/ipc";
import { isMacosPlatform } from "~/lib/platform";
import { clearQueryData } from "~/lib/query-client";

export default function AgentCacheSetting() {
  const { t } = useLingui();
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
        icon={MessagesSquare}
        title={t`Agent 会话缓存`}
        description={t`本机会话索引与摘要`}
        compact
      >
        <Button
          id="settings-agent-cache"
          variant="outline"
          size="sm"
          aria-describedby="settings-agent-cache-description"
          disabled={busy}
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
        <AlertDialogContent className="md:max-w-md">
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
          {error && (
            <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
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
