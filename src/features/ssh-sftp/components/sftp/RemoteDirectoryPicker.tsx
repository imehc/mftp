import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import {
  CancelledError,
  type Query,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowUp, Folder, FolderOpen, Home, RefreshCw } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { FieldError } from "~/components/ui/field";
import { StateView } from "~/components/workbench";
import { MaterialInput as Input } from "~/components/workbench/MaterialInput";
import {
  isSameOrChildPath,
  nameCollator,
  normalizeRemotePath,
  parentPath,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import {
  directoryQuery,
  isSessionDirectoryQuery,
} from "~/features/ssh-sftp/queries";
import { describeError } from "~/lib/errors";
import { firstFormError } from "~/lib/form-errors";
import * as ipc from "~/lib/ipc";
import { useSettingsStore } from "~/store/settings";

interface RemoteDirectoryPickerProps {
  open: boolean;
  title: string;
  sessionId: string;
  initialPath: string;
  disabledPath?: string;
  onOpenChange: (open: boolean) => void;
  onSelect: (path: string) => void;
}

export default function RemoteDirectoryPicker({
  open,
  title,
  sessionId,
  initialPath,
  disabledPath,
  onOpenChange,
  onSelect,
}: RemoteDirectoryPickerProps) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [path, setPath] = useState(initialPath);
  const pathRef = useRef(normalizeRemotePath(initialPath));
  const pendingPathRef = useRef<string | null>(null);
  const client = useQueryClient();
  const query = useQuery({
    ...directoryQuery(sessionId, path),
    enabled: false,
  });
  const entries = query.data ?? [];
  const generation = useRef({ value: 0 });
  const [loading, setLoading] = useState(false);
  const pathForm = useForm({
    defaultValues: {
      path: initialPath,
    },
    validators: {
      onSubmit: z.object({
        path: z
          .string()
          .trim()
          .min(1, t`请输入路径`),
      }),
    },
    onSubmit: async ({ value }) => {
      await loadPath(value.path);
    },
  });
  const directories = entries
    .filter((entry) => entry.isDir)
    .sort((a, b) => nameCollator.compare(a.name, b.name));
  const cannotSelect = !!disabledPath && isSameOrChildPath(path, disabledPath);

  const loadPath = async (nextPath: string) => {
    const normalized = normalizeRemotePath(nextPath.trim());
    const current = ++generation.current.value;
    pendingPathRef.current = normalized;
    setLoading(true);
    let cancelled = false;
    try {
      await client.query(directoryQuery(sessionId, normalized));
      if (current !== generation.current.value) return;
      pathRef.current = normalized;
      setPath(normalized);
      pathForm.reset({
        path: normalized,
      });
    } catch (e) {
      if (e instanceof CancelledError) {
        cancelled = true;
        return;
      }
      if (current === generation.current.value)
        toast.error(describeError(e, t));
    } finally {
      if (current === generation.current.value) {
        if (!cancelled) pendingPathRef.current = null;
        setLoading(false);
      }
    }
  };

  // loadPath 与表单提交 / goHome 共享；用 effect event，使对话框
  // 不会在父组件每次渲染时都重载。
  const loadPathOnOpen = useEffectEvent(loadPath);
  useEffect(() => {
    const current = generation.current;
    if (open) void loadPathOnOpen(initialPath);
    return () => {
      current.value++;
      pendingPathRef.current = null;
    };
  }, [open, initialPath, sessionId]);

  // 选择器打开期间若后台上传/写操作触发失效，同步刷新当前展示的子目录列表。
  const refreshOnInvalidate = useEffectEvent((targetQuery: Query) => {
    if (!open) return;
    const activePath = pendingPathRef.current ?? pathRef.current;
    if (!isSessionDirectoryQuery(targetQuery, sessionId, activePath)) return;
    void loadPath(activePath);
  });

  useEffect(() => {
    if (!open) return;
    return client.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "invalidate") {
        refreshOnInvalidate(event.query);
      }
    });
  }, [client, open]);

  async function goHome() {
    const current = ++generation.current.value;
    setLoading(true);
    try {
      const home = await ipc.sftpHome(sessionId);
      if (current === generation.current.value) await loadPath(home);
    } catch (e) {
      if (current === generation.current.value) {
        toast.error(describeError(e, t));
        setLoading(false);
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogLayoutContent
        placement="responsive-sheet"
        className="md:max-w-xl"
        showCloseButton={false}
        aria-describedby={undefined}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>{title}</DialogTitle>
        </DialogLayoutHeader>

        <DialogLayoutBody className="flex flex-col gap-3 overflow-hidden">
          <div
            className={cn(
              "flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center",
              liquid ? "sm:gap-2" : "sm:gap-1",
            )}
          >
            <ActionGroup
              material={liquid}
              size="md"
              className={cn("gap-1", liquid && "self-start")}
              aria-label={t`目录导航`}
            >
              <ActionGroupItem
                variant="ghost"
                size="icon-sm"
                aria-label={t`主目录`}
                title={t`主目录`}
                onClick={goHome}
                disabled={loading}
              >
                <Home />
              </ActionGroupItem>
              <ActionGroupItem
                variant="ghost"
                size="icon-sm"
                aria-label={t`上级目录`}
                title={t`上级目录`}
                onClick={() => void loadPath(parentPath(path))}
                disabled={loading || path === "/"}
              >
                <ArrowUp />
              </ActionGroupItem>
              <ActionGroupItem
                variant="ghost"
                size="icon-sm"
                aria-label={t`刷新`}
                title={t`刷新`}
                onClick={() => void loadPath(path)}
                disabled={loading}
              >
                <RefreshCw
                  className={cn(loading && "motion-safe:animate-spin")}
                />
              </ActionGroupItem>
            </ActionGroup>
            <form
              autoComplete="off"
              className="flex min-w-0 flex-1 items-center gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void pathForm.handleSubmit();
              }}
            >
              <pathForm.Field name="path">
                {(field) => {
                  const error = firstFormError(field.state.meta.errors);
                  return (
                    <div className="min-w-0 flex-1">
                      <Input
                        desktopOnly
                        id="remote-dir-path"
                        className="font-mono text-base md:text-xs"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        aria-invalid={!!error}
                        aria-describedby={
                          error ? "remote-dir-path-error" : undefined
                        }
                      />
                      {error ? (
                        <FieldError id="remote-dir-path-error">
                          {error}
                        </FieldError>
                      ) : null}
                    </div>
                  );
                }}
              </pathForm.Field>
              <Button type="submit" variant="outline" disabled={loading}>
                <FolderOpen data-icon="inline-start" /> <Trans>打开</Trans>
              </Button>
            </form>
          </div>
          <div className="border-border/80 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border">
            <div className="min-h-64">
              {loading && directories.length === 0 ? (
                <StateView
                  kind="loading"
                  className="h-64"
                  title={<Trans>加载中…</Trans>}
                />
              ) : directories.length === 0 ? (
                <StateView
                  kind="empty"
                  className="h-64"
                  icon={<FolderOpen className="size-4" />}
                  title={<Trans>没有子文件夹</Trans>}
                />
              ) : (
                directories.map((entry) => {
                  const disabled =
                    !!disabledPath &&
                    isSameOrChildPath(entry.path, disabledPath);
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      className="border-border/45 hover:bg-muted/50 flex min-h-11 w-full cursor-pointer items-center gap-2.5 border-b px-3 py-2 text-left text-sm transition-colors last:border-b-0 disabled:cursor-not-allowed disabled:opacity-50 md:min-h-0 md:text-[13px]"
                      disabled={loading || disabled}
                      onClick={() => void loadPath(entry.path)}
                    >
                      <Folder className="text-primary size-4 shrink-0" />
                      <span className="min-w-0 truncate">{entry.name}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </DialogLayoutBody>

        <DialogLayoutFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <Trans>取消</Trans>
          </Button>
          <Button disabled={cannotSelect} onClick={() => onSelect(path)}>
            <Trans>选择当前文件夹</Trans>
          </Button>
        </DialogLayoutFooter>
      </DialogLayoutContent>
    </Dialog>
  );
}
