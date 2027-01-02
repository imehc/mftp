import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { KeyRound, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { HairlineList, StateView, SurfacePanel } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { describeError } from "~/lib/errors";

import { type JwtDecoded, SHA_VARIANTS, type ShaVariant } from "./algorithms";

// 用等宽占位保留换行后的行高，计算期间不展示或复制上一份摘要。
const DIGEST_CHARS: Record<ShaVariant, number> = {
  "SHA-1": 40,
  "SHA-256": 64,
  "SHA-384": 96,
  "SHA-512": 128,
};

function InlineCopyButton({
  value,
  name,
}: {
  value: string | undefined;
  name: string;
}) {
  const { t } = useLingui();
  const liquid = useLiquidPageActive();
  return (
    <CopyButton
      variant={liquid ? "outline" : "ghost"}
      materialBackdrop={liquid ? "scene" : undefined}
      size="icon-xs"
      value={value ?? ""}
      disabled={value === undefined}
      aria-busy={value === undefined || undefined}
      label={t`复制 ${name}`}
      className="text-muted-foreground hover:text-foreground shrink-0"
      onError={(error) => toast.error(describeError(error, t))}
    />
  );
}

export function ShaDigestView({
  liquid,
  digests,
  pending,
}: {
  liquid: boolean;
  digests: Record<ShaVariant, string> | null;
  pending: boolean;
}) {
  if (!digests && !pending) {
    return (
      <div className="flex min-h-40 flex-1 items-center justify-center p-6">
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
    <div
      data-material-panel={liquid ? "" : undefined}
      aria-busy={pending || undefined}
      className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto p-3 md:p-4"
    >
      <SurfacePanel variant="inset">
        <HairlineList>
          {SHA_VARIANTS.map((variant) => {
            const digest = digests?.[variant];
            return (
              <div
                key={variant}
                className="flex flex-col gap-1 py-2.5 first:pt-0.5 last:pb-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-mono text-xs font-semibold">
                    {variant}
                  </span>
                  <InlineCopyButton name={variant} value={digest} />
                </div>
                <p className="text-foreground relative font-mono text-xs leading-relaxed break-all select-all">
                  {digest ?? (
                    <>
                      <span aria-hidden className="invisible select-none">
                        {"0".repeat(DIGEST_CHARS[variant])}
                      </span>
                      <span className="text-muted-foreground absolute inset-x-0 top-0 select-none">
                        {variant === "SHA-256" ? (
                          <Trans>正在计算摘要</Trans>
                        ) : (
                          "…"
                        )}
                      </span>
                    </>
                  )}
                </p>
              </div>
            );
          })}
        </HairlineList>
      </SurfacePanel>
    </div>
  );
}

export function JwtDecodedView({
  jwt,
  liquid,
}: {
  jwt: JwtDecoded | null;
  liquid: boolean;
}) {
  const { i18n } = useLingui();

  if (!jwt) {
    return (
      <div className="flex min-h-40 flex-1 items-center justify-center p-6">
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
    <div
      data-material-panel={liquid ? "" : undefined}
      className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:p-4"
    >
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
        action={<InlineCopyButton name="Header" value={jwt.header} />}
      >
        <pre className="text-foreground overflow-x-auto font-mono text-xs leading-relaxed">
          <code>{jwt.header}</code>
        </pre>
      </SurfacePanel>

      <SurfacePanel
        variant="inset"
        title="Payload"
        action={<InlineCopyButton name="Payload" value={jwt.payload} />}
      >
        <pre className="text-foreground overflow-x-auto font-mono text-xs leading-relaxed">
          <code>{jwt.payload}</code>
        </pre>
      </SurfacePanel>

      <SurfacePanel
        variant="inset"
        title="Signature"
        action={<InlineCopyButton name="Signature" value={jwt.signature} />}
      >
        <p className="text-muted-foreground font-mono text-xs break-all select-all">
          {jwt.signature}
        </p>
      </SurfacePanel>
    </div>
  );
}
