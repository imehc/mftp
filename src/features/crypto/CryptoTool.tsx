import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ArrowLeftRight, Eraser, Repeat2 } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { triggerHaptic } from "~/lib/haptics";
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

/** 紧凑轻胶囊选项开关：替代旧式复选框，直接融入画布栏头。 */
function OptionPill({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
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

/**
 * 加解密（极简两层双栏工作台）：
 * 唯一融合顶栏承载算法切换，下方满高双栏就近承载方向切换、轻胶囊选项、清空与复制，
 * 消除多层横杠叠加与底部冗余状态条。
 */
export default function CryptoTool() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const crypto = useCrypto();
  const algoLabel =
    ALGORITHMS.find((item) => item.id === crypto.algorithm)?.label ?? "Base64";

  const inputPlaceholder =
    crypto.algorithm === "sha"
      ? t`输入要计算哈希摘要的文本`
      : crypto.algorithm === "jwt"
        ? t`粘贴 JWT 令牌（支持含 Bearer 前缀）`
        : crypto.mode === "encode"
          ? t`输入要编码的文本`
          : t`输入要解码的内容`;

  const algorithmSelector = (
    <Tabs
      value={crypto.algorithm}
      onValueChange={(value) => {
        if (
          value === "base64" ||
          value === "url" ||
          value === "hex" ||
          value === "sha" ||
          value === "jwt"
        ) {
          crypto.setAlgorithm(value);
        }
      }}
      className="min-w-0 gap-0"
    >
      <TabsList aria-label={t`选择算法`} className="h-7.5 p-0.5">
        {ALGORITHMS.map((item) => (
          <TabsTrigger key={item.id} value={item.id} className="px-2.5 text-xs">
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>加解密</Trans>}
        trailing={<div className="hidden md:flex">{algorithmSelector}</div>}
      />

      {/* 移动端：紧凑横滑算法条，避免挤占标题栏 */}
      <div className="border-border/80 bg-canvas/45 flex shrink-0 items-center overflow-x-auto border-b px-3 py-1.5 md:hidden">
        {algorithmSelector}
      </div>

      {/* 桌面端满高双栏；移动端上下卡片流（软键盘友好、不压扁） */}
      {desktop ? (
        <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-1">
          {/* 左栏：输入与方向控制 */}
          <section className="border-border/80 flex min-h-0 min-w-0 flex-col border-r">
            <div className="border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
              <div className="flex min-w-0 items-center gap-2">
                <label
                  htmlFor="crypto-input"
                  className="text-foreground text-xs font-semibold"
                >
                  {crypto.isBidirectional ? (
                    crypto.mode === "encode" ? (
                      <Trans>明文</Trans>
                    ) : (
                      algoLabel
                    )
                  ) : crypto.algorithm === "jwt" ? (
                    "JWT"
                  ) : (
                    <Trans>输入</Trans>
                  )}
                </label>

                {crypto.isBidirectional ? (
                  <button
                    type="button"
                    onClick={() =>
                      crypto.setMode(
                        crypto.mode === "encode" ? "decode" : "encode",
                      )
                    }
                    aria-label={t`切换编码与解码`}
                    title={t`切换编码与解码`}
                    className="bg-muted/60 text-muted-foreground hover:bg-accent hover:text-foreground inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors"
                  >
                    <ArrowLeftRight aria-hidden className="size-3" />
                    <span>
                      {crypto.mode === "encode" ? (
                        <Trans>编码</Trans>
                      ) : (
                        <Trans>解码</Trans>
                      )}
                    </span>
                  </button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {crypto.input ? (
                  <>
                    <TextStats
                      chars={crypto.input.length}
                      bytes={crypto.inputBytes}
                    />
                    <Button
                      variant="ghost"
                      size="icon-xs"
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

            <textarea
              id="crypto-input"
              data-slot="textarea"
              value={crypto.input}
              onChange={(event) => crypto.setInput(event.target.value)}
              placeholder={inputPlaceholder}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={!!crypto.error}
              className="placeholder:text-muted-foreground/70 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13.5px] leading-relaxed outline-none"
            />
          </section>

          {/* 右栏：结果、轻选项开关与就近操作 */}
          <section className="bg-canvas/40 flex min-h-0 min-w-0 flex-col">
            <div className="border-border/70 flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
              <div className="flex min-w-0 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto">
                <label
                  htmlFor="crypto-output"
                  className="text-foreground shrink-0 text-xs font-semibold"
                >
                  {crypto.isBidirectional ? (
                    crypto.mode === "encode" ? (
                      algoLabel
                    ) : (
                      <Trans>明文</Trans>
                    )
                  ) : (
                    <Trans>结果</Trans>
                  )}
                </label>

                {crypto.algorithm === "base64" ? (
                  <OptionPill
                    active={crypto.urlSafe}
                    onClick={() => crypto.setUrlSafe(!crypto.urlSafe)}
                    title={t`URL 安全字符（-_ 替代 +/）`}
                  >
                    <Trans>URL 安全</Trans>
                  </OptionPill>
                ) : null}

                {crypto.algorithm === "sha" ||
                (crypto.algorithm === "hex" && crypto.mode === "encode") ? (
                  <OptionPill
                    active={crypto.uppercase}
                    onClick={() => crypto.setUppercase(!crypto.uppercase)}
                  >
                    <Trans>大写</Trans>
                  </OptionPill>
                ) : null}

                {crypto.algorithm === "hex" && crypto.mode === "encode" ? (
                  <OptionPill
                    active={crypto.spacedHex}
                    onClick={() => crypto.setSpacedHex(!crypto.spacedHex)}
                  >
                    <Trans>空格分隔</Trans>
                  </OptionPill>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {crypto.isBidirectional && crypto.output && !crypto.error ? (
                  <>
                    <TextStats
                      chars={crypto.output.length}
                      bytes={crypto.outputBytes}
                      className="mr-1"
                    />
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t`互换`}
                      title={t`将结果写回输入并切换模式`}
                      onClick={crypto.swap}
                    >
                      <Repeat2 />
                    </Button>
                  </>
                ) : null}
                <CopyButton
                  variant="soft"
                  size="xs"
                  value={crypto.output}
                  disabled={!crypto.output || !!crypto.error}
                  showLabel
                  label={
                    crypto.algorithm === "sha" ? t`复制 SHA-256` : t`复制结果`
                  }
                  onError={(error) => toast.error(describeError(error, t))}
                />
              </div>
            </div>

            {crypto.error ? (
              <div className="p-4">
                <InlineErrorBanner>{crypto.error}</InlineErrorBanner>
              </div>
            ) : crypto.algorithm === "sha" ? (
              <ShaDigestView digests={crypto.shaDigests} />
            ) : crypto.algorithm === "jwt" ? (
              <JwtDecodedView jwt={crypto.jwt} />
            ) : (
              <textarea
                id="crypto-output"
                data-slot="textarea"
                value={crypto.output}
                readOnly
                placeholder={t`转换结果将实时显示在这里`}
                spellCheck={false}
                className="placeholder:text-muted-foreground/70 app-scroll-safe-end min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13.5px] leading-relaxed outline-none"
              />
            )}
          </section>
        </div>
      ) : (
        <div className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3">
          {/* 移动端输入卡片 */}
          <section className="border-border/80 bg-card flex flex-col overflow-hidden rounded-xl border">
            <div className="border-border/60 flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <label
                  htmlFor="crypto-input"
                  className="text-foreground text-xs font-semibold"
                >
                  {crypto.isBidirectional ? (
                    crypto.mode === "encode" ? (
                      <Trans>明文</Trans>
                    ) : (
                      algoLabel
                    )
                  ) : crypto.algorithm === "jwt" ? (
                    "JWT"
                  ) : (
                    <Trans>输入</Trans>
                  )}
                </label>
                {crypto.isBidirectional ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      triggerHaptic("selection");
                      crypto.setMode(
                        crypto.mode === "encode" ? "decode" : "encode",
                      );
                    }}
                    aria-label={t`切换编码与解码`}
                  >
                    <ArrowLeftRight data-icon="inline-start" />
                    {crypto.mode === "encode" ? (
                      <Trans>编码</Trans>
                    ) : (
                      <Trans>解码</Trans>
                    )}
                  </Button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {crypto.input ? (
                  <>
                    <TextStats
                      chars={crypto.input.length}
                      bytes={crypto.inputBytes}
                    />
                    <Button
                      variant="ghost"
                      size="icon-xs"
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

            <textarea
              id="crypto-input"
              data-slot="textarea"
              value={crypto.input}
              onChange={(event) => crypto.setInput(event.target.value)}
              placeholder={inputPlaceholder}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={!!crypto.error}
              className="placeholder:text-muted-foreground/70 min-h-32 w-full resize-none bg-transparent p-3.5 font-mono text-base leading-relaxed outline-none"
            />
          </section>

          {/* 移动端结果卡片 */}
          <section className="border-border/80 bg-canvas/50 flex min-h-44 flex-1 flex-col overflow-hidden rounded-xl border">
            <div className="border-border/60 flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <label
                  htmlFor="crypto-output"
                  className="text-foreground shrink-0 text-xs font-semibold"
                >
                  {crypto.isBidirectional ? (
                    crypto.mode === "encode" ? (
                      algoLabel
                    ) : (
                      <Trans>明文</Trans>
                    )
                  ) : (
                    <Trans>结果</Trans>
                  )}
                </label>

                {crypto.algorithm === "base64" ? (
                  <OptionPill
                    active={crypto.urlSafe}
                    onClick={() => crypto.setUrlSafe(!crypto.urlSafe)}
                    title={t`URL 安全字符（-_ 替代 +/）`}
                  >
                    <Trans>URL 安全</Trans>
                  </OptionPill>
                ) : null}

                {crypto.algorithm === "sha" ||
                (crypto.algorithm === "hex" && crypto.mode === "encode") ? (
                  <OptionPill
                    active={crypto.uppercase}
                    onClick={() => crypto.setUppercase(!crypto.uppercase)}
                  >
                    <Trans>大写</Trans>
                  </OptionPill>
                ) : null}

                {crypto.algorithm === "hex" && crypto.mode === "encode" ? (
                  <OptionPill
                    active={crypto.spacedHex}
                    onClick={() => crypto.setSpacedHex(!crypto.spacedHex)}
                  >
                    <Trans>空格分隔</Trans>
                  </OptionPill>
                ) : null}
              </div>

              <div className="ml-auto flex shrink-0 items-center gap-1">
                {crypto.isBidirectional && crypto.output && !crypto.error ? (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t`互换`}
                    title={t`将结果写回输入并切换模式`}
                    onClick={() => {
                      triggerHaptic("selection");
                      crypto.swap();
                    }}
                  >
                    <Repeat2 />
                  </Button>
                ) : null}
                <CopyButton
                  variant="soft"
                  size="xs"
                  value={crypto.output}
                  disabled={!crypto.output || !!crypto.error}
                  showLabel
                  label={
                    crypto.algorithm === "sha" ? t`复制 SHA-256` : t`复制结果`
                  }
                  onError={(error) => toast.error(describeError(error, t))}
                />
              </div>
            </div>

            {crypto.error ? (
              <div className="p-3.5">
                <InlineErrorBanner>{crypto.error}</InlineErrorBanner>
              </div>
            ) : crypto.algorithm === "sha" ? (
              <ShaDigestView digests={crypto.shaDigests} />
            ) : crypto.algorithm === "jwt" ? (
              <JwtDecodedView jwt={crypto.jwt} />
            ) : (
              <textarea
                id="crypto-output"
                data-slot="textarea"
                value={crypto.output}
                readOnly
                placeholder={t`转换结果将实时显示在这里`}
                spellCheck={false}
                className="placeholder:text-muted-foreground/70 min-h-32 w-full flex-1 resize-none bg-transparent p-3.5 font-mono text-base leading-relaxed outline-none"
              />
            )}
          </section>
        </div>
      )}
    </main>
  );
}
