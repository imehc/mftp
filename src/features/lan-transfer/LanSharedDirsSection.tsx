import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Copy, Folder, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { HairlineList, StateView, SurfacePanel } from "~/components/workbench";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import { useSettingsStore } from "~/store/settings";
import type { LanSharedDir } from "~/types";

import LanConfirmDialog from "./LanConfirmDialog";
import { useLanDialogFocus } from "./use-lan-dialog-focus";

interface Props {
  shares: LanSharedDir[];
  running: boolean;
  openShare: () => void;
  deleteShare: (id: string) => void;
}

export default function LanSharedDirsSection({
  shares,
  running,
  openShare,
  deleteShare,
}: Props) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [pending, setPending] = useState<LanSharedDir | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const pendingName = pending?.name ?? "";
  const pendingPath = pending?.path ?? "";
  const dialogFocus = useLanDialogFocus();

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copyPath(share: LanSharedDir) {
    try {
      await copyPlainText(share.path);
      setCopiedId(share.id);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiedId(null), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <>
      {shares.length === 0 ? (
        <StateView
          kind="empty"
          className="py-14"
          icon={<Folder className="size-4" />}
          title={<Trans>暂无共享目录</Trans>}
          description={
            <Trans>添加本机文件夹后，同局域网设备即可按权限浏览或传输</Trans>
          }
          action={
            <Button variant="soft" size="sm" onClick={openShare}>
              <Plus data-icon="inline-start" />
              <Trans>添加共享目录</Trans>
            </Button>
          }
        />
      ) : (
        <SurfacePanel variant="inset" className="lan-shared-dirs">
          <HairlineList>
            {shares.map((share) => (
              <div
                key={share.id}
                data-lan-record=""
                className={cn(
                  "group/share flex items-center gap-2.5 py-2.5",
                  !liquid && "first:pt-0.5 last:pb-0.5",
                )}
              >
                <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-md">
                  <Folder aria-hidden className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    data-lan-record-title=""
                    className="truncate text-[13px] font-medium"
                  >
                    {share.name}
                  </div>
                  <div className="text-muted-foreground mt-0.5 truncate font-mono text-[11px]">
                    {share.path}
                  </div>
                </div>
                <ActionGroup
                  aria-label={t`共享目录操作`}
                  className={
                    liquid
                      ? undefined
                      : "transition-opacity motion-reduce:transition-none md:opacity-0 md:group-focus-within/share:opacity-100 md:group-hover/share:opacity-100 pointer-coarse:opacity-100"
                  }
                >
                  <ActionGroupItem
                    size="icon-xs"
                    title={t`复制路径`}
                    aria-label={t`复制路径`}
                    className="text-muted-foreground hover:text-foreground shrink-0"
                    onClick={() => void copyPath(share)}
                  >
                    {copiedId === share.id ? (
                      <Check className="text-success" />
                    ) : (
                      <Copy />
                    )}
                  </ActionGroupItem>
                  <ActionGroupItem
                    destructive
                    size="icon-xs"
                    title={t`删除共享目录`}
                    aria-label={t`删除共享目录`}
                    className="text-muted-foreground hover:text-destructive shrink-0"
                    onClick={(event) => {
                      dialogFocus.remember(event.currentTarget);
                      setPending(share);
                    }}
                  >
                    <Trash2 />
                  </ActionGroupItem>
                </ActionGroup>
              </div>
            ))}
          </HairlineList>
        </SurfacePanel>
      )}

      <LanConfirmDialog
        open={pending !== null}
        onCloseAutoFocus={dialogFocus.restore}
        onOpenChange={(open) => !open && setPending(null)}
        title={t`删除共享目录`}
        description={
          <>
            {t`确定删除共享目录“${pendingName}”？`}
            <span className="mt-2 block font-mono text-xs break-all">
              {pendingPath}
            </span>
            {running ? (
              <span className="mt-2 block">
                <Trans>正在下载此目录文件的传输会被中断。</Trans>
              </span>
            ) : null}
          </>
        }
        confirmLabel={t`删除`}
        onConfirm={() => {
          if (pending) void deleteShare(pending.id);
        }}
      />
    </>
  );
}
