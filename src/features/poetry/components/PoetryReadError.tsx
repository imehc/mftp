import { Trans, useLingui } from "@lingui/react/macro";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import type { AppError } from "~/types";

export default function PoetryReadError({
  error,
  onRetry,
}: {
  error: AppError;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="p-3">
      <InlineErrorBanner
        action={
          <Button variant="outline" size="xs" onClick={onRetry}>
            <Trans comment="重新读取失败的诗词内容">重试</Trans>
          </Button>
        }
      >
        <span className="font-medium">
          <Trans>读取失败</Trans>
        </span>
        <span className="text-muted-foreground mt-0.5 block">
          {describeError(error, t)}
        </span>
      </InlineErrorBanner>
    </div>
  );
}
