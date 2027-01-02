import { useLingui } from "@lingui/react/macro";
import { Ellipsis } from "lucide-react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { ActionListSheetContent } from "~/components/ui/dialog-layout";

import type { SftpAction } from "./sftp-actions";

export default function SftpActionsMobile({
  name,
  open,
  onOpenChange,
  actions,
}: {
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: SftpAction[];
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size={liquid ? "icon" : "icon-sm"}
          aria-label={t`更多文件操作`}
        >
          <Ellipsis />
        </Button>
      </DialogTrigger>
      <ActionListSheetContent
        aria-describedby={undefined}
        header={<DialogTitle className="truncate">{name}</DialogTitle>}
      >
        {actions.map(({ label, icon: Icon, run, destructive }, index) => (
          <div
            key={label}
            className={
              destructive && index > 0
                ? "border-border/70 mt-1 border-t pt-1"
                : undefined
            }
          >
            <Button
              variant={destructive ? "destructive" : "ghost"}
              density="row"
              onClick={() => {
                onOpenChange(false);
                run();
              }}
            >
              <Icon />
              {label}
            </Button>
          </div>
        ))}
      </ActionListSheetContent>
    </Dialog>
  );
}
