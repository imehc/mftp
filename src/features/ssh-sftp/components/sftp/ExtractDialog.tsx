import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { FolderOpen } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { z } from "zod";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "~/components/ui/dialog";
import { DialogLayoutHeader } from "~/components/ui/dialog-layout";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { MaterialInput as Input } from "~/components/workbench/MaterialInput";
import type { ExtractState } from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import { firstFormError } from "~/lib/form-errors";

interface ExtractDialogProps {
  extractTarget: ExtractState;
  directoryPickerOpen: boolean;
  setExtractTarget: Dispatch<SetStateAction<ExtractState>>;
  chooseExtractParent: () => void;
  confirmExtract: () => void;
}

export default function ExtractDialog({
  extractTarget,
  directoryPickerOpen,
  setExtractTarget,
  chooseExtractParent,
  confirmExtract,
}: ExtractDialogProps) {
  const { t } = useLingui();
  const form = useForm({
    defaultValues: {
      outName: "",
    },
    validators: {
      onSubmit: z.object({
        outName: z
          .string()
          .trim()
          .min(1, t`名称不能为空`)
          .refine((value) => !/[\\/]/.test(value), t`名称不能包含斜杠`),
      }),
    },
    onSubmit: () => {
      confirmExtract();
    },
  });
  useEffect(() => {
    if (extractTarget)
      form.reset({
        outName: extractTarget.outName,
      });
  }, [extractTarget, form]);
  return (
    <Dialog
      open={!!extractTarget && !directoryPickerOpen}
      onOpenChange={(open) =>
        !open && !directoryPickerOpen && setExtractTarget(null)
      }
    >
      <DialogContent showCloseButton={false} className="md:max-w-lg">
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans>解压</Trans>
          </DialogTitle>
          <DialogDescription className="truncate">
            {extractTarget?.entry.name ?? ""}
          </DialogDescription>
        </DialogLayoutHeader>
        {extractTarget ? (
          <FieldGroup>
            <form.Field name="outName">
              {(field) => {
                const error = firstFormError(field.state.meta.errors);
                return (
                  <Field data-invalid={!!error}>
                    <FieldLabel htmlFor="extract-folder-name">
                      <Trans>文件夹名称</Trans>
                    </FieldLabel>
                    <Input
                      desktopOnly
                      id="extract-folder-name"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                        setExtractTarget((current) =>
                          current
                            ? {
                                ...current,
                                outName: event.target.value,
                              }
                            : current,
                        );
                      }}
                      aria-invalid={!!error}
                      aria-describedby={
                        error ? "extract-folder-name-error" : undefined
                      }
                    />
                    {error ? (
                      <FieldError id="extract-folder-name-error">
                        {error}
                      </FieldError>
                    ) : null}
                  </Field>
                );
              }}
            </form.Field>
            <Field>
              <FieldLabel>
                <Trans>位置</Trans>
              </FieldLabel>
              <div className="flex min-w-0 items-center gap-2">
                <div className="border-border/80 bg-muted/35 min-w-0 flex-1 truncate rounded-lg border px-2.5 py-1.5 font-mono text-xs">
                  {extractTarget.remoteParent}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={chooseExtractParent}
                >
                  <FolderOpen data-icon="inline-start" /> <Trans>选择</Trans>
                </Button>
              </div>
            </Field>
          </FieldGroup>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => setExtractTarget(null)}>
            <Trans>取消</Trans>
          </Button>
          <Button onClick={() => void form.handleSubmit()}>
            <Trans>解压</Trans>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
