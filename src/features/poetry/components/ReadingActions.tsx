import { useLingui } from "@lingui/react/macro";
import { Check, Columns2, Copy, Rows2 } from "lucide-react";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import type { PoemDetail as PoemDetailModel } from "~/types";

import { usePoetryLiquid } from "../poetry-material";

export default function ReadingActions({
  copied,
  splitMode,
  canSplit = true,
  onCopy,
  onLayoutChange,
}: {
  copied: boolean;
  splitMode: boolean;
  canSplit?: boolean;
  onCopy: () => void;
  onLayoutChange: () => void;
}) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const Control = liquid ? ActionGroupItem : Button;
  const layoutLabel = splitMode ? t`切换为通读布局` : t`切换为对照布局`;
  const controls = (
    <>
      <Control
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t`复制`}
        title={t`复制`}
        onClick={onCopy}
      >
        {copied ? <Check className="text-primary" /> : <Copy />}
      </Control>
      {canSplit ? (
        <Control
          type="button"
          variant={!liquid && splitMode ? "soft" : "ghost"}
          size="icon-sm"
          aria-label={layoutLabel}
          title={layoutLabel}
          onClick={onLayoutChange}
        >
          {splitMode ? <Columns2 /> : <Rows2 />}
        </Control>
      ) : null}
    </>
  );
  return liquid ? (
    <ActionGroup aria-label={t`阅读操作`}>{controls}</ActionGroup>
  ) : (
    controls
  );
}

export function formatPoemForCopy(detail: PoemDetailModel): string {
  const byline = [detail.dynasty ? `[${detail.dynasty}]` : "", detail.author]
    .filter(Boolean)
    .join(" ");
  return [detail.title, byline, "", ...detail.body].join("\n").trim();
}
