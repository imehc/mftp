import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { SshKnownHost } from "~/bindings";
import { CopyButton, useCopyFeedback } from "~/components/CopyButton";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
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
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  HairlineList,
  InlineErrorBanner,
  StateView,
} from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { KeyManagerGroup } from "~/features/ssh-sftp/components/keys/KeyManagerGroup";
import { describeError } from "~/lib/errors";
import * as ipc from "~/lib/ipc";
import { invalidateData } from "~/lib/query-client";
import { useSettingsStore } from "~/store/settings";

interface Props {
  enabled: boolean;
}

function KnownHostActions({
  item,
  onRemove,
}: {
  item: SshKnownHost;
  onRemove: () => void;
}) {
  const { t } = useLingui();
  const { copied, copy } = useCopyFeedback({
    onError: (error) => toast.error(describeError(error, t)),
  });
  const copyLabel = copied ? t`已复制` : t`复制指纹`;
  return (
    <ActionGroup aria-label={t`主机操作`}>
      <Tooltip liquidMode="essential">
        <TooltipTrigger asChild>
          <ActionGroupItem
            size="icon-sm"
            aria-label={copyLabel}
            className={copied ? "text-success" : undefined}
            onClick={() => void copy(item.fingerprint)}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </ActionGroupItem>
        </TooltipTrigger>
        <TooltipContent>{copyLabel}</TooltipContent>
      </Tooltip>
      <Tooltip liquidMode="essential">
        <TooltipTrigger asChild>
          <ActionGroupItem
            destructive
            size="icon-sm"
            aria-label={t`移除信任`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </ActionGroupItem>
        </TooltipTrigger>
        <TooltipContent>
          <Trans>移除信任</Trans>
        </TooltipContent>
      </Tooltip>
    </ActionGroup>
  );
}

export default function KnownHostsList({ enabled }: Props) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const liquidPage = useLiquidPageActive();
  const [pendingDelete, setPendingDelete] = useState<SshKnownHost | null>(null);
  const {
    data: knownHosts = [],
    error,
    isLoading,
  } = useQuery({
    queryKey: ["ssh-known-hosts"],
    queryFn: ipc.sshKnownHostsList,
    enabled,
  });
  const pendingTarget = pendingDelete
    ? `${pendingDelete.host}:${pendingDelete.port}`
    : "";

  async function remove(item: SshKnownHost) {
    const target = `${item.host}:${item.port}`;
    try {
      await ipc.sshKnownHostDelete(item.host, item.port);
      void invalidateData(["ssh-known-hosts"]);
      toast.success(t`已移除已知主机 ${target}`);
    } catch (cause) {
      toast.error(describeError(cause, t));
    } finally {
      setPendingDelete(null);
    }
  }

  return (
    <>
      {error ? (
        <InlineErrorBanner>{describeError(error, t)}</InlineErrorBanner>
      ) : null}
      <KeyManagerGroup
        variant="inset"
        title={
          knownHosts.length > 0 ? (
            <Plural
              value={{ knownHostCount: knownHosts.length }}
              one="已信任 # 台主机"
              other="已信任 # 台主机"
            />
          ) : (
            <Trans>已信任主机</Trans>
          )
        }
      >
        {isLoading ? (
          <StateView
            kind="loading"
            className="py-6"
            title={<Trans>加载中…</Trans>}
          />
        ) : knownHosts.length === 0 ? (
          <StateView
            kind="empty"
            className="py-6"
            icon={<ShieldCheck className="size-4" />}
            title={<Trans>暂无已知主机</Trans>}
            description={
              <Trans>
                首次连接 SSH 服务器并确认指纹后，信任记录会保存在这里
              </Trans>
            }
          />
        ) : (
          <HairlineList>
            {knownHosts.map((item) => {
              const target = `${item.host}:${item.port}`;
              return (
                <div
                  key={target}
                  data-ssh-key-row={liquidPage ? "" : undefined}
                  className="group/known flex items-start gap-2.5 py-2.5 first:pt-0.5 last:pb-0.5"
                >
                  <span className="bg-muted/70 text-muted-foreground mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md">
                    <ShieldCheck aria-hidden className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={
                        liquidPage
                          ? "flex flex-wrap items-center gap-1.5"
                          : "flex items-center gap-1.5"
                      }
                    >
                      <p
                        className={
                          liquidPage
                            ? "min-w-0 font-mono text-xs font-medium break-all"
                            : "truncate font-mono text-xs font-medium"
                        }
                      >
                        {target}
                      </p>
                      <Badge
                        variant="secondary"
                        className="shrink-0 font-mono text-[10px]"
                      >
                        {item.keyType}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground mt-0.5 font-mono text-[11px] break-all">
                      {item.fingerprint}
                    </p>
                  </div>
                  {liquidPage ? (
                    <KnownHostActions
                      item={item}
                      onRemove={() => setPendingDelete(item)}
                    />
                  ) : (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <CopyButton
                        value={item.fingerprint}
                        aria-label={t`复制指纹`}
                      />
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t`移除信任`}
                        className="text-muted-foreground hover:text-destructive shrink-0 transition-opacity motion-reduce:transition-none md:opacity-0 md:group-focus-within/known:opacity-100 md:group-hover/known:opacity-100 pointer-coarse:opacity-100"
                        onClick={() => setPendingDelete(item)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </HairlineList>
        )}
      </KeyManagerGroup>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>移除已知主机</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t`移除“${pendingTarget}”的信任记录？下次连接该服务器时将重新核对主机密钥指纹。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              onClick={() => {
                if (pendingDelete) void remove(pendingDelete);
              }}
            >
              <Trans>移除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
