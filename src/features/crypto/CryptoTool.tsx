import "./crypto-material.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowLeftRight,
  Circle,
  CircleCheck,
  Eraser,
  Repeat2,
} from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner } from "~/components/workbench";
import { withLiquidPage } from "~/components/workbench/LiquidPageScope";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { triggerHaptic } from "~/lib/haptics";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { JwtDecodedView, ShaDigestView } from "./CryptoResults";
import { type CryptoAlgorithm, useCrypto } from "./use-crypto";

const ALGORITHMS: ReadonlyArray<{ id: CryptoAlgorithm; label: string }> = [
  { id: "base64", label: "Base64" },
  { id: "url", label: "URL" },
  { id: "hex", label: "Hex" },
  { id: "sha", label: "SHA" },
  { id: "jwt", label: "JWT" },
];

function OptionPill({
  liquid,
  active,
  onChange,
  title,
  children,
}: {
  liquid: boolean;
  active: boolean;
  onChange: (active: boolean) => void;
  title?: string;
  children: React.ReactNode;
}) {
  if (liquid) {
    const Icon = active ? CircleCheck : Circle;
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={active}
        onClick={() => onChange(!active)}
        title={title}
      >
        <Icon
          aria-hidden
          data-icon="inline-start"
          className={active ? "text-success" : undefined}
        />
        {children}
      </Button>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={() => onChange(!active)}
      className={cn(
        "focus-visible:ring-ring/50 h-9 shrink-0 cursor-pointer rounded-md px-2.5 text-xs font-medium transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 md:h-6 md:px-2 md:text-[11px]",
        active
          ? "bg-accent-soft text-primary"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function TextStats({
  chars,
  bytes,
  className,
}: {
  chars: number;
  bytes: number;
  className?: string;
}) {
  const size = formatBytes(bytes);
  return (
    <span
      data-crypto-stats=""
      className={cn(
        "text-muted-foreground font-mono text-[11px] tabular-nums",
        className,
      )}
    >
      <Trans>
        {chars} 字符 / {size}
      </Trans>
    </span>
  );
}

function TextEditor({
  liquid,
  bytes,
  value,
  ...props
}: React.ComponentProps<"textarea"> & {
  liquid: boolean;
  bytes: number;
  value: string;
}) {
  return (
    <div data-crypto-editor="" className="contents">
      <textarea
        {...props}
        data-slot="textarea"
        data-variant={liquid ? "quiet" : undefined}
        value={value}
        spellCheck={false}
      />
      {liquid && value && <TextStats chars={value.length} bytes={bytes} />}
    </div>
  );
}

function CryptoTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const liquid = useLiquidMaterialEffects() && isDesktopPlatform();
  const crypto = useCrypto();
  const { algorithm, mode, isBidirectional, input, output, error } = crypto;
  const algoLabel =
    ALGORITHMS.find((item) => item.id === algorithm)?.label ?? "Base64";
  const encode = mode === "encode";
  const canSwap = isBidirectional && !!output && !error;
  const shaPending =
    liquid && algorithm === "sha" && !!input && !error && !crypto.shaDigests;
  const name =
    algorithm === "sha" ? "SHA-256" : algorithm === "jwt" ? "Payload" : null;
  const inputPlaceholder =
    algorithm === "sha"
      ? t`输入要计算哈希摘要的文本`
      : algorithm === "jwt"
        ? t`粘贴 JWT 令牌（支持含 Bearer 前缀）`
        : encode
          ? t`输入要编码的文本`
          : t`输入要解码的内容`;

  function changeMode() {
    if (!desktop) triggerHaptic("selection");
    crypto.setMode(encode ? "decode" : "encode");
  }

  const algorithmSelector = (
    <Tabs
      value={algorithm}
      onValueChange={(value) => {
        const next = ALGORITHMS.find((item) => item.id === value);
        if (next) crypto.setAlgorithm(next.id);
      }}
      className="min-w-0 gap-0"
    >
      <TabsList
        aria-label={t`选择算法`}
        size={liquid ? "md" : undefined}
        className="h-7.5 p-0.5"
      >
        {ALGORITHMS.map((item) => (
          <TabsTrigger key={item.id} value={item.id} className="px-2.5 text-xs">
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );

  const modeLabel = encode ? <Trans>编码</Trans> : <Trans>解码</Trans>;
  const page = (
    <main
      data-crypto-page=""
      data-crypto-liquid={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        liquidToolbar
        desktopMode={liquid ? "title-only" : "default"}
        title={<Trans>加解密</Trans>}
        trailing={
          !liquid && <div className="hidden md:flex">{algorithmSelector}</div>
        }
      >
        {liquid && !desktop ? (
          <div data-material-paint-region="" className="min-w-0">
            {algorithmSelector}
          </div>
        ) : null}
      </ToolPageHeader>
      {liquid ? (
        desktop && (
          <div
            data-window-toolbar=""
            data-liquid-toolbar=""
            data-tauri-drag-region="deep"
            data-material-paint-region=""
            className="flex shrink-0 items-center px-4 py-2"
          >
            {algorithmSelector}
          </div>
        )
      ) : (
        <div className="border-border/80 bg-canvas/45 flex shrink-0 items-center overflow-x-auto border-b px-3 py-1.5 md:hidden">
          {algorithmSelector}
        </div>
      )}

      {/* 复用同一对编辑节点，材质切换与窗口缩放都不重建输入。 */}
      <div
        data-crypto-workspace=""
        className={
          desktop
            ? "grid min-h-0 flex-1 grid-cols-2 grid-rows-1"
            : "app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3"
        }
      >
        <section
          className={
            desktop
              ? "border-border/80 flex min-h-0 min-w-0 flex-col border-r"
              : "border-border/80 bg-card flex flex-col overflow-hidden rounded-xl border"
          }
        >
          <div
            data-material-paint-region=""
            className={
              desktop
                ? "border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4"
                : "border-border/60 flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
            }
          >
            <div className="flex min-w-0 items-center gap-2">
              <label
                htmlFor="crypto-input"
                className="text-foreground text-xs font-semibold"
              >
                {isBidirectional ? (
                  encode ? (
                    <Trans>明文</Trans>
                  ) : (
                    algoLabel
                  )
                ) : algorithm === "jwt" ? (
                  "JWT"
                ) : (
                  <Trans>输入</Trans>
                )}
              </label>
              {isBidirectional &&
                (desktop && !liquid ? (
                  <button
                    type="button"
                    onClick={changeMode}
                    aria-label={t`切换编码与解码`}
                    title={t`切换编码与解码`}
                    className="bg-muted/60 text-muted-foreground hover:bg-accent hover:text-foreground inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors"
                  >
                    <ArrowLeftRight aria-hidden className="size-3" />
                    <span>{modeLabel}</span>
                  </button>
                ) : (
                  <Button
                    type="button"
                    variant={liquid ? "outline" : "secondary"}
                    size={liquid ? "sm" : "xs"}
                    onClick={changeMode}
                    aria-label={t`切换编码与解码`}
                    title={desktop ? t`切换编码与解码` : undefined}
                  >
                    <ArrowLeftRight data-icon="inline-start" />
                    {modeLabel}
                  </Button>
                ))}
            </div>
            <div
              className={cn(
                "flex shrink-0 items-center",
                desktop ? "gap-1.5" : "gap-1",
              )}
            >
              {input ? (
                <>
                  {!liquid && (
                    <TextStats chars={input.length} bytes={crypto.inputBytes} />
                  )}
                  <Button
                    variant={liquid ? "outline" : "ghost"}
                    size={liquid ? "icon" : "icon-xs"}
                    aria-label={t`清空`}
                    title={t`清空`}
                    onClick={() => crypto.setInput("")}
                  >
                    <Eraser />
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          <TextEditor
            id="crypto-input"
            liquid={liquid}
            bytes={crypto.inputBytes}
            value={input}
            onChange={(event) => crypto.setInput(event.target.value)}
            placeholder={inputPlaceholder}
            autoCorrect="off"
            autoCapitalize="off"
            aria-invalid={!!error}
            className={
              desktop
                ? "placeholder:text-muted-foreground/70 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13.5px] leading-relaxed outline-none"
                : "placeholder:text-muted-foreground/70 min-h-32 w-full resize-none bg-transparent p-3.5 font-mono text-base leading-relaxed outline-none"
            }
          />
        </section>
        <section
          data-crypto-output={algorithm}
          className={
            desktop
              ? "workbench-pane bg-canvas/40 flex min-h-0 min-w-0 flex-col"
              : "border-border/80 bg-canvas/50 flex min-h-44 flex-1 flex-col overflow-hidden rounded-xl border"
          }
        >
          <div
            data-material-paint-region=""
            className={
              desktop
                ? "border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4"
                : "border-border/60 flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
            }
          >
            <div
              className={
                desktop
                  ? "flex min-w-0 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto"
                  : "flex min-w-0 flex-wrap items-center gap-1.5"
              }
            >
              <label
                htmlFor="crypto-output"
                data-crypto-repeated-label={
                  isBidirectional && encode ? "" : undefined
                }
                className="text-foreground shrink-0 text-xs font-semibold"
              >
                {isBidirectional ? (
                  encode ? (
                    algoLabel
                  ) : (
                    <Trans>明文</Trans>
                  )
                ) : (
                  <Trans>结果</Trans>
                )}
              </label>
              {algorithm === "base64" && (
                <OptionPill
                  liquid={liquid}
                  active={crypto.urlSafe}
                  onChange={crypto.setUrlSafe}
                  title={t`URL 安全字符（-_ 替代 +/）`}
                >
                  <Trans>URL 安全</Trans>
                </OptionPill>
              )}
              {(algorithm === "sha" || (algorithm === "hex" && encode)) && (
                <OptionPill
                  liquid={liquid}
                  active={crypto.uppercase}
                  onChange={crypto.setUppercase}
                >
                  <Trans>大写</Trans>
                </OptionPill>
              )}
              {algorithm === "hex" && encode && (
                <OptionPill
                  liquid={liquid}
                  active={crypto.spacedHex}
                  onChange={crypto.setSpacedHex}
                >
                  <Trans>空格分隔</Trans>
                </OptionPill>
              )}
            </div>
            <div
              data-crypto-reserve-swap={
                liquid && isBidirectional && !canSwap ? "" : undefined
              }
              className={cn(
                "flex shrink-0 items-center gap-1",
                !desktop && "ml-auto",
              )}
            >
              {canSwap ? (
                <>
                  {desktop && !liquid && (
                    <TextStats
                      chars={output.length}
                      bytes={crypto.outputBytes}
                      className="mr-1"
                    />
                  )}
                  <Button
                    variant={liquid ? "outline" : "ghost"}
                    size={liquid ? "icon" : "icon-xs"}
                    aria-label={t`互换`}
                    title={t`将结果写回输入并切换模式`}
                    onClick={() => {
                      if (!desktop) triggerHaptic("selection");
                      crypto.swap();
                    }}
                  >
                    <Repeat2 />
                  </Button>
                </>
              ) : null}
              <CopyButton
                key={algorithm}
                keepMaterialOnDisable={liquid && algorithm === "sha"}
                aria-busy={shaPending || undefined}
                labelClassName={
                  liquid && algorithm === "hex" && encode
                    ? "crypto-copy-label"
                    : undefined
                }
                variant={liquid ? "outline" : "soft"}
                size={liquid ? "sm" : desktop ? "xs" : "icon-xs"}
                value={output}
                disabled={!output || !!error}
                showLabel={desktop || liquid}
                preserveLabel={liquid}
                label={name ? t`复制 ${name}` : t`复制`}
                onError={(failure) => toast.error(describeError(failure, t))}
              />
            </div>
          </div>
          {error ? (
            <div className={liquid ? "" : desktop ? "p-4" : "p-3.5"}>
              <InlineErrorBanner>{error}</InlineErrorBanner>
            </div>
          ) : algorithm === "sha" ? (
            <ShaDigestView
              liquid={liquid}
              digests={crypto.shaDigests}
              pending={shaPending}
            />
          ) : algorithm === "jwt" ? (
            <JwtDecodedView jwt={crypto.jwt} liquid={liquid} />
          ) : (
            <TextEditor
              id="crypto-output"
              liquid={liquid}
              bytes={crypto.outputBytes}
              value={output}
              readOnly
              placeholder={t`转换结果将实时显示在这里`}
              className={
                desktop
                  ? "placeholder:text-muted-foreground/70 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13.5px] leading-relaxed outline-none"
                  : "placeholder:text-muted-foreground/70 min-h-32 w-full flex-1 resize-none bg-transparent p-3.5 font-mono text-base leading-relaxed outline-none"
              }
            />
          )}
        </section>
      </div>
    </main>
  );
  if (!isDesktopPlatform()) return page;
  return (
    <MaterialPaintBoundary
      generation={desktop ? "crypto-wide" : "crypto-compact"}
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-crypto-page]"
    >
      {page}
    </MaterialPaintBoundary>
  );
}

export default withLiquidPage(CryptoTool);
