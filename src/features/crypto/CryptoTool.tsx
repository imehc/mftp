import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowDownUp, Eraser } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import FixedToggleGroup from "~/components/FixedToggleGroup";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { ToggleGroupItem } from "~/components/ui/toggle-group";
import { describeError } from "~/lib/errors";

import { type CryptoAlgorithm, useCrypto } from "./use-crypto";

/**
 * 加解密（全画布 IDE 双栏工作台）：
 * 取消外围卡片留白与多余表单框，采用顶部紧凑工具带 + 满高双栏画布 + 底部状态条。
 */
export default function CryptoTool() {
  const { t } = useLingui();
  const crypto = useCrypto();
  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ToolPageHeader
        title={<Trans>加解密</Trans>}
        trailing={
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              disabled={!crypto.input}
              onClick={() => crypto.setInput("")}
            >
              <Eraser data-icon="inline-start" />
              <Trans>清空</Trans>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!crypto.output || !!crypto.error}
              onClick={crypto.swap}
              title={t`将结果写回输入并切换模式`}
            >
              <ArrowDownUp data-icon="inline-start" />
              <Trans>互换</Trans>
            </Button>
            <CopyButton
              variant="soft"
              size="sm"
              value={crypto.output}
              disabled={!crypto.output}
              showLabel
              label={t`复制结果`}
              onError={(error) => toast.error(describeError(error))}
            />
          </div>
        }
      />

      {/* 顶部紧凑模式带 */}
      <div className="border-border/80 bg-canvas/45 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 md:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <FixedToggleGroup
            type="single"
            variant="segmented"
            aria-label={t`选择算法`}
            value={crypto.algorithm}
            onValueChange={(value) => {
              if (value === "base64" || value === "url" || value === "hex") {
                crypto.setAlgorithm(value as CryptoAlgorithm);
              }
            }}
          >
            <ToggleGroupItem value="base64">Base64</ToggleGroupItem>
            <ToggleGroupItem value="url">URL</ToggleGroupItem>
            <ToggleGroupItem value="hex">Hex</ToggleGroupItem>
          </FixedToggleGroup>
          <FixedToggleGroup
            type="single"
            variant="segmented"
            aria-label={t`模式`}
            value={crypto.mode}
            onValueChange={(value) => {
              if (value === "encode" || value === "decode")
                crypto.setMode(value);
            }}
          >
            <ToggleGroupItem value="encode">
              <Trans>编码</Trans>
            </ToggleGroupItem>
            <ToggleGroupItem value="decode">
              <Trans>解码</Trans>
            </ToggleGroupItem>
          </FixedToggleGroup>
        </div>

        {crypto.algorithm === "base64" ? (
          <label
            htmlFor="crypto-url-safe"
            className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-2 text-xs transition-colors"
          >
            <Checkbox
              id="crypto-url-safe"
              checked={crypto.urlSafe}
              onCheckedChange={(value) => crypto.setUrlSafe(value === true)}
            />
            <span>
              <Trans>URL 安全字符（-_ 替代 +/）</Trans>
            </span>
          </label>
        ) : null}
      </div>

      {/* 满高双栏无缝画布 */}
      <div className="grid min-h-0 flex-1 grid-rows-2 md:grid-cols-2 md:grid-rows-1">
        <section className="border-border/80 flex min-h-0 min-w-0 flex-col border-b md:border-r md:border-b-0">
          <div className="border-border/60 text-muted-foreground flex h-8 shrink-0 items-center justify-between border-b px-3 text-[11px] font-medium md:px-4">
            <label htmlFor="crypto-input">
              <Trans>输入</Trans>
            </label>
            <span className="tabular-nums">{crypto.input.length}</span>
          </div>
          <textarea
            id="crypto-input"
            value={crypto.input}
            onChange={(event) => crypto.setInput(event.target.value)}
            placeholder={
              crypto.mode === "encode"
                ? t`输入要编码的文本`
                : t`输入要解码的内容`
            }
            spellCheck={false}
            aria-invalid={!!crypto.error}
            className="placeholder:text-muted-foreground/60 min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-sm leading-relaxed outline-none md:p-4"
          />
        </section>

        <section className="bg-canvas/35 flex min-h-0 min-w-0 flex-col">
          <div className="border-border/60 text-muted-foreground flex h-8 shrink-0 items-center justify-between border-b px-3 text-[11px] font-medium md:px-4">
            <label htmlFor="crypto-output">
              <Trans>结果</Trans>
            </label>
            <span className="tabular-nums">{crypto.output.length}</span>
          </div>
          <textarea
            id="crypto-output"
            value={crypto.output}
            readOnly
            spellCheck={false}
            className="min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-sm leading-relaxed outline-none md:p-4"
          />
        </section>
      </div>

      {/* 底部极细状态条 */}
      <footer className="border-border/80 bg-canvas/55 flex min-h-7 shrink-0 items-center justify-between gap-3 border-t px-3 py-1 text-xs md:px-4">
        <span
          role={crypto.error ? "alert" : "status"}
          className={
            crypto.error ? "text-destructive" : "text-muted-foreground"
          }
        >
          {crypto.error ? (
            crypto.error
          ) : crypto.output ? (
            <Trans>实时转换就绪</Trans>
          ) : (
            <Trans>输入内容即时转换</Trans>
          )}
        </span>
        <span className="text-muted-foreground font-mono text-[11px] uppercase">
          {crypto.algorithm} · {crypto.mode}
        </span>
      </footer>
    </main>
  );
}
