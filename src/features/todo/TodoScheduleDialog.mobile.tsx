import { Trans } from "@lingui/react/macro";
import { useState } from "react";

import { AnimatedHeight } from "~/components/motion";
import { Dialog, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";

import type { TodoScheduleOverlayProps } from "./todo-schedule-overlay";

/** 移动弹层将日历与时间滚轮分页展示，避免纵向滚动与滚轮拖拽手势冲突。 */
export default function TodoScheduleDialogMobile({
  open,
  onOpenChange,
  trigger,
  calendar,
  controls,
  actions,
}: TodoScheduleOverlayProps) {
  const [step, setStep] = useState<"date" | "time">("date");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setStep("date");
        onOpenChange(next);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogLayoutContent
        placement="responsive-sheet"
        className="md:max-w-sm"
        aria-describedby={undefined}
        showCloseButton={false}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>
            <Trans>计划时间</Trans>
          </DialogTitle>
        </DialogLayoutHeader>
        <DialogLayoutBody className="flex flex-col gap-3">
          <Tabs
            value={step}
            onValueChange={(value) => {
              if (value === "date" || value === "time") setStep(value);
            }}
            className="gap-3"
          >
            <TabsList className="w-full">
              <TabsTrigger value="date">
                <Trans>日期</Trans>
              </TabsTrigger>
              <TabsTrigger value="time">
                <Trans>时间</Trans>
              </TabsTrigger>
            </TabsList>
            <AnimatedHeight transitionKey={step} innerClassName="min-h-68">
              <TabsContent value="date">
                {/* 七列按正文实际宽度分配，系统字号增大时不能沿用视口推算的最小列宽。 */}
                <div className="@container mx-auto w-full max-w-84">
                  {calendar}
                </div>
              </TabsContent>
              <TabsContent value="time">{controls}</TabsContent>
            </AnimatedHeight>
          </Tabs>
        </DialogLayoutBody>
        <DialogLayoutFooter className="flex-col gap-3 md:flex-col">
          {actions}
        </DialogLayoutFooter>
      </DialogLayoutContent>
    </Dialog>
  );
}
