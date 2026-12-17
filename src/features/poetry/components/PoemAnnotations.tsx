import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ChevronRight, UserRound } from "lucide-react";
import { useId } from "react";

import { CollapsibleMotion } from "~/components/motion";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import type { AuthorBio } from "~/types";

export function AnnotationSection({
  title,
  body,
}: {
  title: React.ReactNode;
  body: string;
}) {
  if (!body.trim()) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
      <p className="text-foreground/90 text-sm leading-7 whitespace-pre-line">
        {body}
      </p>
    </section>
  );
}

/** 渲染单行平仄谱，平声柔淡、仄声略沉，便于直观感知格律节奏。 */
function StrainLine({ line }: { line: string }) {
  return (
    <p className="tracking-widest">
      {[...line].map((char, index) => (
        <span
          key={index}
          className={cn(
            char === "仄"
              ? "text-foreground/85 font-medium"
              : char === "平"
                ? "text-muted-foreground"
                : "text-muted-foreground/55",
          )}
        >
          {char}
        </span>
      ))}
    </p>
  );
}

export function CollapsibleStrains({
  strains,
  open,
  onOpenChange,
}: {
  strains: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const contentId = useId();
  if (strains.length === 0) return null;
  return (
    <section className="flex flex-col items-center">
      <Button
        variant="ghost"
        size="xs"
        type="button"
        className="text-muted-foreground hover:text-foreground"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls={contentId}
      >
        <ChevronRight
          data-icon="inline-start"
          className={cn(
            "transition-transform motion-reduce:transition-none",
            open && "rotate-90",
          )}
          aria-hidden
        />
        <Trans>平仄</Trans>
      </Button>
      <CollapsibleMotion open={open} id={contentId} className="w-full max-w-md">
        <div className="border-border/70 bg-muted/35 mt-2 rounded-lg border px-4 py-2.5 text-center font-mono text-xs leading-6">
          {strains.map((line, index) => (
            <StrainLine key={index} line={line} />
          ))}
        </div>
      </CollapsibleMotion>
    </section>
  );
}

/** 注释页直接展示资料；面板切换由阅读容器统一负责。 */
export function PoemAnnotationContent({
  remark,
  appreciation,
  notes,
}: {
  remark: string;
  appreciation: string;
  notes: string[];
}) {
  const { t } = useLingui();
  if (!remark.trim() && !appreciation.trim() && notes.length === 0) {
    return (
      <p className="text-muted-foreground py-2 text-xs">
        <Trans comment="当前诗词没有注释、赏析或源注释时的阅读空态">
          暂无注释
        </Trans>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-5 wrap-break-word">
      <AnnotationSection title={t`注释`} body={remark} />
      <AnnotationSection title={t`赏析`} body={appreciation} />
      {notes.length > 0 ? (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-muted-foreground text-xs font-medium">{t`源注释`}</h3>
          <ul className="text-muted-foreground flex list-disc flex-col gap-1.5 pl-4 text-sm leading-6">
            {notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function AuthorBioSheet({
  bio,
  onClose,
  onBrowseAuthor,
}: {
  bio: AuthorBio | null;
  onClose: () => void;
  onBrowseAuthor?: (author: string) => void;
}) {
  return (
    <Sheet open={bio !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="max-md:inset-x-0 max-md:top-auto max-md:right-auto max-md:bottom-0 max-md:h-auto max-md:max-h-[75dvh] max-md:w-full max-md:max-w-none max-md:border-t max-md:border-l-0 md:w-90 md:max-w-[85vw]"
      >
        <SheetHeader>
          <SheetTitle className="font-poetry text-lg tracking-wide">
            {bio?.name}
          </SheetTitle>
          <SheetDescription>{bio?.dynasty}</SheetDescription>
        </SheetHeader>
        <p className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 text-sm leading-7 whitespace-pre-line">
          {bio?.desc || <Trans>暂无作者小传。</Trans>}
        </p>
        {bio && onBrowseAuthor ? (
          <div className="border-border/80 border-t px-4 py-3">
            <Button
              variant="soft"
              size="sm"
              className="w-full"
              onClick={() => {
                onBrowseAuthor(bio.name);
                onClose();
              }}
            >
              <UserRound data-icon="inline-start" />
              <Trans>查看作者作品</Trans>
            </Button>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
