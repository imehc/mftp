import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { CalendarDays, ChevronRight } from "lucide-react";

import type { PoemDetail } from "~/types";

import { usePoetryLiquid } from "../poetry-material";

/** 紧凑的「每日一诗」置顶推荐入口，保持克制不挤压作品列表。 */
export default function DailyPoemLink({
  poem,
  active = false,
  onSelect,
}: {
  poem: PoemDetail;
  active?: boolean;
  onSelect: (uid: string) => void;
}) {
  const liquid = usePoetryLiquid();
  return (
    <button
      data-directory-bar={liquid ? "" : undefined}
      type="button"
      onClick={() => onSelect(poem.uid)}
      aria-current={active ? "true" : undefined}
      className={cn(
        "border-border/70 relative flex h-11 shrink-0 cursor-pointer items-center gap-2 border-b px-3 text-left text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:h-9",
        active ? "bg-accent/70" : "bg-primary/4 hover:bg-accent/55",
      )}
    >
      {active ? (
        <span
          aria-hidden
          className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
        />
      ) : null}
      <CalendarDays className="text-primary size-3.5 shrink-0" aria-hidden />
      <span className="text-muted-foreground shrink-0">
        <Trans>每日一诗</Trans>
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{poem.title}</span>
      <ChevronRight
        className="text-muted-foreground/60 size-3.5 shrink-0"
        aria-hidden
      />
    </button>
  );
}
