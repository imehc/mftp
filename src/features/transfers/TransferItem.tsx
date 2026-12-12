import { useLingui } from "@lingui/react/macro";

import { InlineErrorBanner } from "~/components/workbench";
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
    <div className="border-border/70 hover:bg-accent/45 @container border-b text-sm transition-colors">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3 py-2.5 md:px-4 @lg:grid-cols-[auto_minmax(0,1fr)_12rem_4.5rem]">
        <div className="col-start-1 row-start-1">
          <TransferStatusIcon transfer={transfer} />
        </div>
        <span
          title={transfer.label}
          className="text-foreground col-start-2 row-start-1 min-w-0 truncate font-medium"
        >
          {transfer.label}
        </span>
        <div className="col-start-3 row-span-2 row-start-1 flex justify-end @lg:col-start-4">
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
          <InlineErrorBanner className="col-span-2 col-start-2 mt-1 @lg:col-span-3">
            {describeError(transfer.controlError ?? transfer.error, t)}
          </InlineErrorBanner>
        ) : null}
      </div>
    </div>
  );
}
