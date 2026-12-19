import { Trans, useLingui } from "@lingui/react/macro";
import { ShieldAlert, ShieldQuestion } from "lucide-react";

import type { SshKnownHostInput } from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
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
import { toIpcError } from "~/lib/errors";

export interface HostKeyChallenge extends SshKnownHostInput {
  kind: "unknown" | "changed";
  expectedFingerprint?: string;
  expectedKeyType?: string;
}

/** 从结构化 IPC 错误中提取 SSH 主机密钥确认挑战；非主机密钥错误返回 null。 */
export function parseHostKeyChallenge(error: unknown): HostKeyChallenge | null {
  if (!error) return null;
  const { payload } = toIpcError(error);
  if (
    payload.kind !== "custom" ||
    (payload.code !== "ssh:host_key_unknown" &&
      payload.code !== "ssh:host_key_changed")
  ) {
    return null;
  }
  const { host, port, keyType, fingerprint, publicKey } = payload.args;
  const parsedPort = Number(port);
  if (
    !host ||
    !Number.isInteger(parsedPort) ||
    parsedPort <= 0 ||
    parsedPort > 65535 ||
    !keyType ||
    !fingerprint ||
    !publicKey
  ) {
    return null;
  }
  return {
    kind: payload.code === "ssh:host_key_changed" ? "changed" : "unknown",
    host,
    port: parsedPort,
    keyType,
    fingerprint,
    publicKey,
    expectedFingerprint: payload.args.expectedFingerprint,
    expectedKeyType: payload.args.expectedKeyType,
  };
}

interface Props {
  challenge: HostKeyChallenge | null;
  busy?: boolean;
  onCancel: () => void;
  onTrust: (challenge: HostKeyChallenge) => void;
}

export default function HostKeyPrompt({
  challenge,
  busy = false,
  onCancel,
  onTrust,
}: Props) {
  const { t } = useLingui();
  const changed = challenge?.kind === "changed";
  const target = challenge ? `${challenge.host}:${challenge.port}` : "";

  return (
    <AlertDialog
      open={challenge !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogContent className="md:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            {changed ? (
              <ShieldAlert
                aria-hidden
                className="text-destructive size-4 shrink-0"
              />
            ) : (
              <ShieldQuestion
                aria-hidden
                className="text-primary size-4 shrink-0"
              />
            )}
            {changed ? (
              <Trans>主机密钥指纹已变更</Trans>
            ) : (
              <Trans>首次连接此主机</Trans>
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {changed ? (
              <Trans>
                服务器 {target}{" "}
                返回的主机密钥与先前信任的记录不一致，可能存在中间人攻击或服务器已重装。请先核对指纹再决定是否替换信任。
              </Trans>
            ) : (
              <Trans>
                无法确认主机 {target} 的真实性。请核对以下 SHA-256
                指纹，确认无误后再继续连接。
              </Trans>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {challenge ? (
          <div className="flex flex-col gap-2.5 text-xs">
            {changed && challenge.expectedFingerprint ? (
              <div className="border-border/80 bg-muted/40 rounded-lg border px-3 py-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium">
                    <Trans>原信任指纹</Trans>
                  </span>
                  {challenge.expectedKeyType ? (
                    <Badge
                      variant="secondary"
                      className="font-mono text-[10px]"
                    >
                      {challenge.expectedKeyType}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-muted-foreground font-mono text-[11px] break-all">
                  {challenge.expectedFingerprint}
                </p>
              </div>
            ) : null}

            <div
              className={
                changed
                  ? "border-destructive/40 bg-destructive/5 rounded-lg border px-3 py-2"
                  : "border-border/80 bg-muted/40 rounded-lg border px-3 py-2"
              }
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-medium">
                  {changed ? (
                    <Trans>当前服务器指纹</Trans>
                  ) : (
                    <Trans>服务器指纹</Trans>
                  )}
                </span>
                <div className="flex items-center gap-1">
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {challenge.keyType}
                  </Badge>
                  <CopyButton
                    value={challenge.fingerprint}
                    aria-label={t`复制指纹`}
                  />
                </div>
              </div>
              <p className="font-mono text-[11px] break-all">
                {challenge.fingerprint}
              </p>
            </div>
          </div>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={onCancel}>
            <Trans>取消</Trans>
          </AlertDialogCancel>
          <AlertDialogAction
            variant={changed ? "destructive" : "soft"}
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              if (challenge) onTrust(challenge);
            }}
          >
            {changed ? (
              <Trans>替换信任并连接</Trans>
            ) : (
              <Trans>信任并连接</Trans>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
