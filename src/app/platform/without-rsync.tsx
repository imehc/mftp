import { Trans, useLingui } from "@lingui/react/macro";
import { TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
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
        <InlineErrorBanner
          tone="warning"
          className="text-foreground shrink-0 items-center rounded-none border-x-0 border-t-0 px-3"
          action={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t`关闭`}
              title={t`关闭`}
              onClick={() => setDismissed(true)}
            >
              <X />
            </Button>
          }
        >
          <strong className="font-medium">
            <Trans>rsync 当前平台不可用</Trans>
          </strong>
          <span className="text-muted-foreground ml-2">{message}</span>
        </InlineErrorBanner>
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
