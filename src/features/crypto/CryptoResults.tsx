import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import { HairlineList, StateView, SurfacePanel } from "~/components/workbench";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";

import { type JwtDecoded, SHA_VARIANTS, type ShaVariant } from "./algorithms";

function InlineCopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await copyPlainText(value);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label ?? t`复制`}
      title={label ?? t`复制`}
      className="text-muted-foreground hover:text-foreground shrink-0"
      onClick={() => void handleCopy()}
    >
      {copied ? <Check className="text-success" /> : <Copy />}
    </Button>
  );
}

export function ShaDigestView({
  digests,
}: {
  digests: Record<ShaVariant, string> | null;
}) {
  if (!digests) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <StateView
          kind="empty"
          icon={<ShieldCheck className="size-4" />}
          title={<Trans>等待输入文本</Trans>}
          description={
            <Trans>实时计算 SHA-256、SHA-512、SHA-384 与 SHA-1 摘要</Trans>
          }
        />
      </div>
    );
  }

  return (
    <div className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
      <SurfacePanel variant="inset">
        <HairlineList>
          {SHA_VARIANTS.map((variant) => {
            const digest = digests[variant];
            return (
              <div
                key={variant}
                className="flex flex-col gap-1 py-2.5 first:pt-0.5 last:pb-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-mono text-xs font-semibold">
                    {variant}
                  </span>
                  <InlineCopyButton value={digest} />
                </div>
                <p className="text-foreground font-mono text-xs leading-relaxed break-all select-all">
                  {digest}
                </p>
              </div>
            );
          })}
        </HairlineList>
      </SurfacePanel>
    </div>
  );
}

export function JwtDecodedView({ jwt }: { jwt: JwtDecoded | null }) {
  const { i18n } = useLingui();

  if (!jwt) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <StateView
          kind="empty"
          icon={<KeyRound className="size-4" />}
          title={<Trans>等待输入 JWT</Trans>}
          description={
            <Trans>本地解析 Header、Payload 与时间声明，不发送网络请求</Trans>
          }
        />
      </div>
    );
  }

  const formatTime = (ms: number) =>
    new Intl.DateTimeFormat(i18n.locale, {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(ms);

  return (
    <div className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:p-4">
      {jwt.expiresAt !== null ||
      jwt.issuedAt !== null ||
      jwt.notBefore !== null ? (
        <SurfacePanel variant="subtle" className="px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
            {jwt.expiresAt !== null ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={cn(
                    "rounded px-1.5 py-0.25 text-[11px] font-medium",
                    jwt.expired
                      ? "bg-destructive/12 text-destructive"
                      : "bg-success/12 text-success",
                  )}
                >
                  {jwt.expired ? (
                    <Trans>已过期</Trans>
                  ) : (
                    <Trans>有效期内</Trans>
                  )}
                </span>
                <span className="text-muted-foreground">
                  exp · {formatTime(jwt.expiresAt)}
                </span>
              </span>
            ) : null}
            {jwt.issuedAt !== null ? (
              <span className="text-muted-foreground">
                iat · {formatTime(jwt.issuedAt)}
              </span>
            ) : null}
            {jwt.notBefore !== null ? (
              <span className="text-muted-foreground">
                nbf · {formatTime(jwt.notBefore)}
              </span>
            ) : null}
          </div>
        </SurfacePanel>
      ) : null}

      <SurfacePanel
        variant="inset"
        title="Header"
        action={<InlineCopyButton value={jwt.header} />}
      >
        <pre className="text-foreground overflow-x-auto font-mono text-xs leading-relaxed">
          <code>{jwt.header}</code>
        </pre>
      </SurfacePanel>

      <SurfacePanel
        variant="inset"
        title="Payload"
        action={<InlineCopyButton value={jwt.payload} />}
      >
        <pre className="text-foreground overflow-x-auto font-mono text-xs leading-relaxed">
          <code>{jwt.payload}</code>
        </pre>
      </SurfacePanel>

      <SurfacePanel
        variant="inset"
        title="Signature"
        action={<InlineCopyButton value={jwt.signature} />}
      >
        <p className="text-muted-foreground font-mono text-xs break-all select-all">
          {jwt.signature}
        </p>
      </SurfacePanel>
    </div>
  );
}
