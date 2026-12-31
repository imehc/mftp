import { Trans, useLingui } from "@lingui/react/macro";
import { UserRound } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import type { AuthorBio } from "~/types";

import { usePoetryLiquid } from "../poetry-material";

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
  const liquid = usePoetryLiquid();
  return (
    <Sheet open={bio !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        materialVariant={liquid ? "panel" : undefined}
        side="right"
        showCloseButton={false}
        className="max-md:max-h-[75dvh] md:w-90 md:max-w-[85vw]"
      >
        <SheetHeader showCloseButton className="border-border/80 border-b">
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
