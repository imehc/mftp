import { cn } from "cn";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import type { PoemSummary } from "~/types";

import { usePoetryLiquid } from "../poetry-material";

interface PoemCardProps {
  poem: PoemSummary;
  query?: string;
  active: boolean;
  onSelect: (uid: string) => void;
}

/** 在原始文本上做子串高亮；归一化仅用于匹配。 */
function Highlight({ text, query }: { text: string; query?: string }) {
  const trimmed = query?.trim();
  if (!trimmed) return <>{text}</>;
  const index = text.indexOf(trimmed);
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="bg-primary/20 text-foreground rounded-sm">
        {trimmed}
      </mark>
      {text.slice(index + trimmed.length)}
    </>
  );
}

function PoemCard({ poem, query, active, onSelect }: PoemCardProps) {
  const liquid = usePoetryLiquid();
  const byline = [poem.dynasty, poem.author].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={() => onSelect(poem.uid)}
      aria-label={poem.title}
      data-selection-source={liquid ? "" : undefined}
      aria-current={active ? "true" : undefined}
      className={cn(
        "border-border/55 focus-visible:ring-ring relative flex w-full min-w-0 cursor-pointer flex-col gap-0.5 border-b px-3.5 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset",
        liquid
          ? ["isolate border-0", !active && "hover:bg-surface/25"]
          : active
            ? "bg-accent/70"
            : "hover:bg-accent/45",
      )}
    >
      {liquid && active ? (
        <MaterialLayer variant="selection" />
      ) : active ? (
        <span
          aria-hidden
          className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
        />
      ) : null}
      <div className="flex w-full min-w-0 items-baseline justify-between gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          <Highlight text={poem.title} query={query} />
        </span>
        {byline ? (
          <span
            className="text-muted-foreground max-w-[44%] shrink-0 truncate text-[11px]"
            title={poem.collectionName || byline}
          >
            {byline}
          </span>
        ) : null}
      </div>
      {poem.excerpt ? (
        <p className="text-muted-foreground/85 line-clamp-1 text-xs leading-relaxed">
          <Highlight text={poem.excerpt} query={query} />
        </p>
      ) : null}
    </button>
  );
}

export default PoemCard;
