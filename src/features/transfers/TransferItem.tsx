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
    <div className="border-border @container border-b text-sm">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2 @lg:grid-cols-[auto_minmax(0,1fr)_10rem_auto]">
        <div className="col-start-1 row-start-1">
          <TransferStatusIcon transfer={transfer} />
        </div>
        <span
          title={transfer.label}
          className="text-foreground col-start-2 row-start-1 min-w-0 truncate font-medium"
        >
          {transfer.label}
        </span>
        <div className="col-start-3 row-span-2 row-start-1 @lg:col-start-4">
          <TransferControls
            transfer={transfer}
            onCancel={onCancel}
            onTogglePause={() => onTogglePause(transfer)}
            onRetry={() => onRetry(transfer)}
          />
        </div>
        <div className="col-start-2 row-start-2 min-w-0 @lg:col-start-3 @lg:row-span-2 @lg:row-start-1">
          <TransferProgress transfer={transfer} />
        </div>
        <div className="col-span-2 col-start-2 row-start-3 min-w-0 @lg:col-span-1 @lg:col-start-2 @lg:row-start-2">
          <TransferMetadata transfer={transfer} />
        </div>
        {transfer.controlError || transfer.error ? (
          <p
            role="alert"
            className="text-destructive col-span-2 col-start-2 text-xs wrap-break-word @lg:col-span-3"
          >
            {describeError(transfer.controlError ?? transfer.error, t)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
