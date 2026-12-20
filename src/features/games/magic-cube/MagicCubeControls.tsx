import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { RotateCcw, RotateCw } from "lucide-react";
import { m } from "motion/react";
import { useId } from "react";

import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { INDICATOR_SPRING } from "~/lib/motion";

import { faceMove } from "./engine";
import { FACE_LABELS } from "./labels";
import { type CubeMove, type CubeOrder, type Face, FACES } from "./types";

export function CubeOutlineControl({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange(value: boolean): void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-1.5 md:px-2">
      <Label htmlFor={id} className="flex-1 cursor-pointer">
        <Trans comment="魔方更多菜单开关，控制所选转层的金色轮廓">
          显示选框
        </Trans>
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

/** 精确转动面板：直选面格 + 层号胶囊 + 三向转动按钮，免下拉快速操作。 */
export function MagicCubeControls({
  order,
  face,
  depth,
  onFace,
  onDepth,
  onTurn,
  disabled,
}: {
  order: CubeOrder;
  face: Face;
  depth: number;
  onFace(face: Face): void;
  onDepth(depth: number): void;
  onTurn(move: CubeMove): void;
  disabled: boolean;
}) {
  const { t } = useLingui();
  const faceIndicatorId = useId();
  const layerIndicatorId = useId();
  const layers = Array.from({ length: order }, (_, i) => i + 1);

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs font-medium">
          <Trans comment="精确转动魔方时选择固定坐标的面">面</Trans>
        </span>
        <div
          role="radiogroup"
          aria-label={t({
            message: "面",
            comment: "精确转动魔方时选择固定坐标的面",
          })}
          className="grid grid-cols-3 gap-1.5"
        >
          {FACES.map((value) => {
            const active = value === face;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onFace(value)}
                className={cn(
                  "focus-visible:ring-ring relative isolate flex min-h-9 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-8",
                  active
                    ? "text-primary border-transparent font-medium"
                    : "border-border/80 bg-muted/35 text-muted-foreground hover:text-foreground",
                )}
              >
                {active ? (
                  <m.span
                    layoutId={faceIndicatorId}
                    transition={INDICATOR_SPRING}
                    aria-hidden
                    className="border-primary/35 bg-accent-soft pointer-events-none absolute inset-0 -z-10 rounded-[inherit] border"
                  />
                ) : null}
                {t(FACE_LABELS[value])}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs font-medium">
          <Trans comment="从所选魔方面向内数的层号">层</Trans>
        </span>
        <div
          role="radiogroup"
          aria-label={t({
            message: "层",
            comment: "从所选魔方面向内数的层号",
          })}
          className="flex flex-wrap gap-1.5"
        >
          {layers.map((layer) => {
            const active = layer === depth;
            const label = t({
              message: `第 ${layer} 层`,
              comment: "魔方从所选面向内数的层号，1 是最外层",
            });
            return (
              <button
                key={layer}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={label}
                onClick={() => onDepth(layer)}
                className={cn(
                  "focus-visible:ring-ring relative isolate flex min-h-9 min-w-9 flex-1 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs tabular-nums transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 motion-reduce:transition-none md:min-h-8",
                  active
                    ? "text-primary border-transparent font-medium"
                    : "border-border/80 bg-muted/35 text-muted-foreground hover:text-foreground",
                )}
              >
                {active ? (
                  <m.span
                    layoutId={layerIndicatorId}
                    transition={INDICATOR_SPRING}
                    aria-hidden
                    className="border-primary/35 bg-accent-soft pointer-events-none absolute inset-0 -z-10 rounded-[inherit] border"
                  />
                ) : null}
                {layer}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={t({
            message: "逆时针转动",
            comment: "正对所选魔方面，将选中层逆时针转 90 度",
          })}
          onClick={() => onTurn(faceMove(face, depth, false, order))}
        >
          <RotateCcw data-icon="inline-start" />
          <span className="tabular-nums">-90°</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={t({
            message: "顺时针转动",
            comment: "正对所选魔方面，将选中层顺时针转 90 度",
          })}
          onClick={() => onTurn(faceMove(face, depth, true, order))}
        >
          <RotateCw data-icon="inline-start" />
          <span className="tabular-nums">+90°</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={t`转动 180 度`}
          onClick={() =>
            onTurn({ ...faceMove(face, depth, true, order), turns: 2 })
          }
        >
          <span className="tabular-nums">180°</span>
        </Button>
      </div>
      <p className="app-description">
        <Trans>方向以正对所选面为准，层号从该面向内数。</Trans>
      </p>
    </div>
  );
}
