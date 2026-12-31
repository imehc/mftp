import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { FolderInput, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { PoetryTranslationPackSummary } from "~/bindings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { describeError } from "~/lib/errors";
import { pickFilePathNative } from "~/lib/files";
import {
  poetryTranslationPackDelete,
  poetryTranslationPackImport,
} from "~/lib/ipc";

import { usePoetryLiquid } from "../poetry-material";

export default function TranslationPackManager({
  packs,
  onChange,
  disabled = false,
}: {
  packs: PoetryTranslationPackSummary[];
  disabled?: boolean;
  onChange: () => void;
}) {
  const { t } = useLingui();
  const liquid = usePoetryLiquid();
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] =
    useState<PoetryTranslationPackSummary | null>(null);
  const pending = useRef(false);

  const importPack = async () => {
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    try {
      const picked = await pickFilePathNative({
        filterName: "JSON",
        extensions: ["json"],
      });
      if (typeof picked !== "string") return;
      const { readTextFile } = await import("@tauri-apps/plugin-fs");
      const count = await poetryTranslationPackImport(
        await readTextFile(picked),
      );
      onChange();
      toast.success(t`译文包已导入`, { description: t`共 ${count} 条译文` });
    } catch (error) {
      toast.error(t`导入失败`, { description: describeError(error, t) });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const confirmDeletePack = async () => {
    const target = pendingDelete;
    if (!target || pending.current || disabled) return;
    setPendingDelete(null);
    pending.current = true;
    setBusy(true);
    try {
      await poetryTranslationPackDelete(target.id);
      onChange();
      toast.success(t`已删除`);
    } catch (error) {
      toast.error(t`操作失败`, { description: describeError(error, t) });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const deletingName = pendingDelete?.name;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-baseline gap-1.5">
          <h2 className="text-muted-foreground text-xs font-medium">
            <Trans>开放译文包</Trans>
          </h2>
          {packs.length > 0 ? (
            <span className="text-muted-foreground/75 font-mono text-[11px] tabular-nums">
              {packs.length}
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy || disabled}
          onClick={() => void importPack()}
        >
          <FolderInput data-icon="inline-start" aria-hidden />
          <Trans>导入</Trans>
        </Button>
      </div>

      <div
        data-material-panel={liquid ? "" : undefined}
        className="border-border/80 bg-surface divide-border/60 divide-y overflow-hidden rounded-lg border"
      >
        {packs.length === 0 ? (
          <p className="text-muted-foreground px-3.5 py-3 text-xs leading-relaxed">
            <Trans>仅导入带作者、来源和许可证的本地 JSON</Trans>
          </p>
        ) : (
          packs.map((pack) => {
            const packName = pack.name;
            const count = pack.entryCount;
            const meta = [pack.author, pack.license, pack.source]
              .filter(Boolean)
              .join(" · ");
            return (
              <div
                key={pack.id}
                className="group hover:bg-accent/40 flex items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium">
                      {pack.name}
                    </span>
                    <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                      <Plural value={count} one="# 篇" other="# 篇" />
                    </span>
                  </div>
                  {meta ? (
                    <p
                      title={meta}
                      className="text-muted-foreground mt-0.5 truncate text-xs"
                    >
                      {meta}
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant={liquid ? "destructive" : "ghost"}
                  materialBackdrop={liquid ? "scene" : undefined}
                  size="icon-xs"
                  disabled={busy || disabled}
                  aria-label={t`删除 ${packName}`}
                  title={t`删除 ${packName}`}
                  className={
                    liquid
                      ? "shrink-0"
                      : "text-muted-foreground hover:text-destructive shrink-0 transition-opacity focus-visible:opacity-100 motion-reduce:transition-none md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 pointer-coarse:opacity-100"
                  }
                  onClick={() => setPendingDelete(pack)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            );
          })
        )}
      </div>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>删除译文包？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deletingName
                ? t`删除「${deletingName}」后无法恢复，原文与已保存的人工修订不受影响。`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t`取消`}</AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              onClick={() => void confirmDeletePack()}
            >
              <Trans>删除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
