import { useLingui } from "@lingui/react/macro";

import { describeError } from "~/lib/errors";
import type { TransferState } from "~/store/transfers";

import { TransferControls } from "./TransferControls";
import { TransferMetadata } from "./TransferMetadata";
import { TransferProgress } from "./TransferProgress";
import { TransferStatusIcon } from "./TransferStatusIcon";

export default function TransferItem({
  transfer,
  onCancel,
  onTogglePause,
  onRetry,
}: {
  transfer: TransferState;
  onCancel: () => void;
  onTogglePause: (transfer: TransferState) => void;
  onRetry: (transfer: TransferState) => void;
}) {
  const { t } = useLingui();
  return (
    <div className="border-border bg-background flex flex-col gap-2 rounded-xl border p-3 text-sm">
      <div className="flex items-center gap-2">
        <TransferStatusIcon transfer={transfer} />
        <span className="text-foreground min-w-0 flex-1 truncate font-medium">
          {transfer.label}
        </span>
        <TransferControls
          transfer={transfer}
          onCancel={onCancel}
          onTogglePause={() => onTogglePause(transfer)}
          onRetry={() => onRetry(transfer)}
        />
      </div>
      <TransferProgress transfer={transfer} />
      <TransferMetadata transfer={transfer} />
      {transfer.controlError || transfer.error ? (
        <p role="alert" className="text-destructive text-xs wrap-break-word">
          {describeError(transfer.controlError ?? transfer.error, t)}
        </p>
      ) : null}
    </div>
  );
}
