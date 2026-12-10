import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useEffect, useId } from "react";
import { z } from "zod";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "~/components/ui/dialog";
import { DialogLayoutHeader } from "~/components/ui/dialog-layout";
import { Field, FieldError } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { firstFormError } from "~/lib/form-errors";

interface Props {
  open: boolean;
  title: string;
  placeholder?: string;
  initialValue?: string;
  confirmText?: string;
  busy?: boolean;
  /** 返回错误文案；null 表示通过。用于把名称规则放到表单层就近提示。 */
  validate?: (value: string) => string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (value: string) => void;
}

/** 一个小型单输入对话框，用于“新建文件夹”/“重命名”这类操作。 */
export default function PromptDialog({
  open,
  title,
  placeholder,
  initialValue = "",
  confirmText,
  busy = false,
  validate,
  onOpenChange,
  onConfirm,
}: Props) {
  const { t } = useLingui();
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const form = useForm({
    defaultValues: {
      value: initialValue,
    },
    validators: {
      onSubmit: z.object({
        value: z
          .string()
          .trim()
          .min(1, t`请输入内容`)
          .superRefine((value, ctx) => {
            const message = validate?.(value);
            if (message) ctx.addIssue({ code: "custom", message });
          }),
      }),
    },
    onSubmit: ({ value }) => {
      onConfirm(value.value.trim());
    },
  });
  useEffect(() => {
    if (open)
      form.reset({
        value: initialValue,
      });
  }, [form, open, initialValue]);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) onOpenChange(value);
      }}
    >
      <DialogContent
        className="ui-density-adaptive max-w-sm"
        showCloseButton={false}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>{title}</DialogTitle>
        </DialogLayoutHeader>
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
          className="flex flex-col gap-3"
        >
          <form.Field name="value">
            {(field) => {
              const error = firstFormError(field.state.meta.errors);
              return (
                <Field data-invalid={!!error}>
                  <Input
                    disabled={busy}
                    id={inputId}
                    autoFocus
                    aria-label={placeholder ?? title}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    placeholder={placeholder}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={!!error}
                    aria-describedby={error ? errorId : undefined}
                  />
                  {error ? <FieldError id={errorId}>{error}</FieldError> : null}
                </Field>
              );
            }}
          </form.Field>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              <Trans>取消</Trans>
            </Button>
            <Button type="submit" disabled={busy}>
              {confirmText ?? t`确定`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
