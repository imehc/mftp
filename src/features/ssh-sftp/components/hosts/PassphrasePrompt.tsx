import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import { z } from "zod";

import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { PasswordInput } from "~/components/ui/password-input";
import { firstFormError } from "~/lib/form-errors";
import type { Host } from "~/types";

interface Props {
  /** 等待口令的主机；隐藏时为 null。 */
  host: Host | null;
  onClose: () => void;
  onSubmit: (passphrase: string) => void;
}

export default function PassphrasePrompt({ host, onClose, onSubmit }: Props) {
  const { t } = useLingui();
  const form = useForm({
    defaultValues: {
      passphrase: "",
    },
    validators: {
      onSubmit: z.object({
        passphrase: z.string().min(1, t`请输入口令`),
      }),
    },
    onSubmit: ({ value }) => {
      onSubmit(value.passphrase);
    },
  });
  useEffect(() => {
    if (host)
      form.reset({
        passphrase: "",
      });
  }, [form, host]);
  return (
    <Dialog open={!!host} onOpenChange={(o) => !o && onClose()}>
      <DialogLayoutContent
        className="md:max-w-sm"
        showCloseButton={false}
        aria-describedby={undefined}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans>输入密钥口令</Trans>
          </DialogTitle>
        </DialogLayoutHeader>
        <DialogLayoutBody>
          <form
            id="ssh-passphrase-form"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              void form.handleSubmit();
            }}
            className="flex flex-col gap-3"
          >
            <form.Field name="passphrase">
              {(field) => {
                const error = firstFormError(field.state.meta.errors);
                const value = host?.label;
                return (
                  <Field data-invalid={!!error}>
                    <FieldLabel htmlFor="passphrase">
                      <Trans>{value} 的私钥口令</Trans>
                    </FieldLabel>
                    <PasswordInput
                      id="passphrase"
                      autoFocus
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder={t`请输入口令`}
                      aria-invalid={!!error}
                      aria-describedby={error ? "passphrase-error" : undefined}
                    />
                    {error ? (
                      <FieldError id="passphrase-error">{error}</FieldError>
                    ) : null}
                  </Field>
                );
              }}
            </form.Field>
          </form>
        </DialogLayoutBody>
        <DialogLayoutFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            <Trans>取消</Trans>
          </Button>
          <Button type="submit" form="ssh-passphrase-form">
            <Trans>连接</Trans>
          </Button>
        </DialogLayoutFooter>
      </DialogLayoutContent>
    </Dialog>
  );
}
