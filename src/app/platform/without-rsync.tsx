import { Trans, useLingui } from "@lingui/react/macro";
import { TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import type {
  RsyncIntegration,
  UseRsyncIntegrationOptions,
} from "~/features/ssh-sftp/components/sftp/rsync-contract";
import { useSettingsStore } from "~/store/settings";

/** 不支持 rsync 的产物：保留共用设置与入口，明确拒绝目录同步，支持收起为工具栏警告图标。 */
export function useRsyncIntegration(
  _options: UseRsyncIntegrationOptions,
): RsyncIntegration {
  const { t } = useLingui();
  const active = useSettingsStore(
    (state) => state.directoryTransferMode === "rsync",
  );
  const [dismissed, setDismissed] = useState(false);
  const message = t`当前平台不支持 rsync，请选择压缩包或直连。`;

  return {
    supported: false,
    active,
    startPreview: async () => {
      toast.error(message);
    },
    notice:
      active && !dismissed ? (
        <div
          role="alert"
          className="border-warning/30 bg-warning/8 text-foreground flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-xs"
        >
          <TriangleAlert
            aria-hidden
            className="text-warning size-3.5 shrink-0"
          />
          <span className="min-w-0 flex-1 wrap-break-word">
            <strong className="font-medium">
              <Trans>rsync 当前平台不可用</Trans>
            </strong>
            <span className="text-muted-foreground ml-2">{message}</span>
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t`关闭`}
            title={t`关闭`}
            className="shrink-0"
            onClick={() => setDismissed(true)}
          >
            <X />
          </Button>
        </div>
      ) : null,
    warningTrigger:
      active && dismissed ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t`rsync 暂不可用`}
          title={t`rsync 暂不可用`}
          className="text-warning hover:text-warning shrink-0"
          onClick={() => setDismissed(false)}
        >
          <TriangleAlert />
        </Button>
      ) : null,
    dialog: null,
  };
}
