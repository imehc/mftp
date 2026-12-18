import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { CheckCircle2, Circle, Pencil, Trash2 } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Dialog, DialogClose, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Spinner } from "~/components/ui/spinner";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { triggerHaptic } from "~/lib/haptics";
import type { TodoItem } from "~/types";

import TodoNoteContent from "./notes/TodoNoteContent";
import { todoDetailsQuery } from "./queries";
import TodoTimestamps from "./TodoTimestamps";

export default function TodoDetailsDialog({
  item,
  pending = false,
  onClose,
  onToggle,
  onEdit,
  onDelete,
}: {
  item: TodoItem | null;
  pending?: boolean;
  onClose: () => void;
  onToggle?: (item: TodoItem) => void;
  onEdit?: (item: TodoItem) => void;
  onDelete?: (item: TodoItem) => void;
}) {
  const { t } = useLingui();
  const query = useQuery(todoDetailsQuery(item?.id, item?.updatedAt));
  const details = query.data ?? null;
  const error = query.error;

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogLayoutContent
        placement="responsive-sheet"
        className="md:max-w-xl"
        aria-describedby={undefined}
        showCloseButton={false}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans>待办详情</Trans>
          </DialogTitle>
        </DialogLayoutHeader>
        <DialogLayoutBody className="flex flex-col gap-4">
          {item ? (
            <>
              <div className="flex min-w-0 flex-col gap-2">
                <h3
                  className={cn(
                    "text-[15px] leading-snug font-semibold wrap-break-word",
                    (item.completed || item.abandoned) &&
                      "text-muted-foreground line-through",
                  )}
                >
                  {item.title}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.priority ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium",
                        item.priority === "high"
                          ? "bg-destructive/10 text-destructive"
                          : item.priority === "medium"
                            ? "bg-warning/12 text-warning"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-1.5 rounded-full",
                          item.priority === "high"
                            ? "bg-destructive"
                            : item.priority === "medium"
                              ? "bg-warning"
                              : "bg-muted-foreground/60",
                        )}
                      />
                      {item.priority === "high" ? (
                        <Trans>高优先级</Trans>
                      ) : item.priority === "medium" ? (
                        <Trans>中优先级</Trans>
                      ) : (
                        <Trans>低优先级</Trans>
                      )}
                    </span>
                  ) : null}
                  {item.category ? (
                    <span className="bg-muted/80 text-muted-foreground max-w-full rounded-md px-2 py-0.5 text-xs wrap-break-word">
                      # {item.category}
                    </span>
                  ) : null}
                  {item.abandoned ? (
                    <span className="bg-muted/80 text-muted-foreground rounded-md px-2 py-0.5 text-xs">
                      <Trans>已废弃</Trans>
                    </span>
                  ) : null}
                </div>
                <TodoTimestamps item={item} details />
              </div>

              {error ? (
                <InlineErrorBanner
                  action={
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        void query.refetch({ cancelRefetch: false })
                      }
                    >
                      <Trans>重试</Trans>
                    </Button>
                  }
                >
                  {describeError(error, t)}
                </InlineErrorBanner>
              ) : !details ? (
                <div
                  className="text-muted-foreground flex items-center gap-2 text-xs"
                  role="status"
                >
                  <Spinner className="size-3.5" />
                  <Trans>加载中…</Trans>
                </div>
              ) : details.document.blocks.length ? (
                <section className="border-border/70 flex flex-col gap-1.5 border-t pt-3">
                  <h3 className="text-muted-foreground text-xs font-medium">
                    <Trans>备注</Trans>
                  </h3>
                  <TodoNoteContent
                    document={details.document}
                    itemId={item.id}
                  />
                </section>
              ) : null}
            </>
          ) : null}
        </DialogLayoutBody>
        <DialogLayoutFooter>
          {item && (onToggle || onEdit || onDelete) ? (
            <>
              {onToggle && !item.abandoned ? (
                <Button
                  type="button"
                  variant={item.completed ? "outline" : "soft"}
                  disabled={pending}
                  onClick={() => {
                    triggerHaptic("light");
                    onToggle(item);
                  }}
                >
                  {item.completed ? (
                    <CheckCircle2 data-icon="inline-start" />
                  ) : (
                    <Circle data-icon="inline-start" />
                  )}
                  {item.completed ? (
                    <Trans>已完成</Trans>
                  ) : (
                    <Trans>标记完成</Trans>
                  )}
                </Button>
              ) : null}
              {onEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => onEdit(item)}
                >
                  <Pencil data-icon="inline-start" />
                  <Trans>编辑</Trans>
                </Button>
              ) : null}
              {onDelete ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  className="max-md:flex-none"
                  disabled={pending}
                  aria-label={t`删除`}
                  onClick={() => onDelete(item)}
                >
                  <Trash2 />
                </Button>
              ) : null}
            </>
          ) : (
            <DialogClose asChild>
              <Button variant="outline" fullWidth>
                <Trans>关闭</Trans>
              </Button>
            </DialogClose>
          )}
        </DialogLayoutFooter>
      </DialogLayoutContent>
    </Dialog>
  );
}
