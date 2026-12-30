import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { FolderOpen } from "lucide-react";
import { type ComponentProps, useEffect } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "~/components/ui/dialog";
import { DialogLayoutHeader } from "~/components/ui/dialog-layout";
import {
  Field as UiField,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { MaterialInput as Input } from "~/components/workbench/MaterialInput";
import {
  createLanSharedDirSchema,
  type LanSharedDirFormValues,
  lanSharedDirFormValuesToInput,
} from "~/features/lan-transfer/lanTransferForms.schema";
import { describeError } from "~/lib/errors";
import { baseName, pickDirectoryNative } from "~/lib/files";
import { firstFormError } from "~/lib/form-errors";
import type { LanSharedDirInput } from "~/types";

interface LanShareDialogProps {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (input: LanSharedDirInput) => Promise<boolean>;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}

const emptyShareFormValues: LanSharedDirFormValues = {
  name: "",
  path: "",
};

export default function LanShareDialog({
  open: dialogOpen,
  busy,
  onOpenChange,
  onAdd,
  onCloseAutoFocus,
}: LanShareDialogProps) {
  const { t } = useLingui();
  const form = useForm({
    defaultValues: emptyShareFormValues,
    validators: {
      onSubmit: createLanSharedDirSchema(t),
    },
    onSubmit: async ({ value }) => {
      await onAdd(lanSharedDirFormValuesToInput(value));
    },
  });

  useEffect(() => {
    if (dialogOpen) form.reset(emptyShareFormValues);
  }, [dialogOpen, form]);

  async function chooseShareDir() {
    try {
      const selected = await pickDirectoryNative(t`选择共享目录`);
      if (!selected) return;
      form.setFieldValue("path", selected);
      if (!form.getFieldValue("name").trim())
        form.setFieldValue("name", baseName(selected));
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent
        data-lan-share-dialog=""
        onCloseAutoFocus={onCloseAutoFocus}
        className="md:max-w-lg"
        showCloseButton={false}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans>添加共享目录</Trans>
          </DialogTitle>
        </DialogLayoutHeader>
        <form
          id="lan-share-form"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <FieldGroup data-lan-share-fields="" density="compact">
            <form.Field name="path">
              {(field) => {
                const error = firstFormError(field.state.meta.errors);
                return (
                  <UiField data-invalid={!!error}>
                    <FieldLabel htmlFor="lan-share-path">
                      <Trans>本地目录</Trans>
                    </FieldLabel>
                    <div className="flex gap-2">
                      <Input
                        id="lan-share-path"
                        readOnly
                        value={field.state.value}
                        placeholder={t`未选择`}
                        className="min-w-0 flex-1 font-mono text-base md:text-xs"
                        aria-invalid={!!error}
                        aria-describedby={
                          error ? "lan-share-path-error" : undefined
                        }
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={chooseShareDir}
                      >
                        <FolderOpen data-icon="inline-start" />
                        <Trans>选择</Trans>
                      </Button>
                    </div>
                    {error ? (
                      <FieldError id="lan-share-path-error">{error}</FieldError>
                    ) : null}
                  </UiField>
                );
              }}
            </form.Field>
            <form.Field name="name">
              {(field) => {
                const error = firstFormError(field.state.meta.errors);
                return (
                  <UiField data-invalid={!!error}>
                    <FieldLabel htmlFor="lan-share-name">
                      <Trans>名称</Trans>
                    </FieldLabel>
                    <Input
                      id="lan-share-name"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      placeholder={t`共享目录`}
                      aria-invalid={!!error}
                      aria-describedby={
                        error ? "lan-share-name-error" : undefined
                      }
                    />
                    {error ? (
                      <FieldError id="lan-share-name-error">{error}</FieldError>
                    ) : null}
                  </UiField>
                );
              }}
            </form.Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            <Trans>取消</Trans>
          </Button>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                form="lan-share-form"
                type="submit"
                disabled={busy || isSubmitting}
              >
                <Trans>添加</Trans>
              </Button>
            )}
          </form.Subscribe>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
