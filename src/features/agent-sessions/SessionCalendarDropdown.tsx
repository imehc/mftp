import type { ComponentProps } from "react";
import { type DropdownProps, useDayPicker } from "react-day-picker";

import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useSettingsStore } from "~/store/settings";

function CalendarDropdown({
  options,
  value,
  disabled,
  "aria-label": label,
  onValueChange,
}: DropdownProps & { onValueChange: (value: string) => void }) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return (
    <Select
      value={String(value)}
      disabled={disabled}
      onValueChange={onValueChange}
    >
      <SelectTrigger size={liquid ? "sm" : "default"} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options?.map((option) => (
            <SelectItem
              key={option.value}
              value={String(option.value)}
              disabled={option.disabled}
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** 月份导航复用共享按钮；日期格继续由范围日历管理。 */
export function SessionCalendarNavButton(props: ComponentProps<"button">) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  if (!liquid) return <button {...props} />;
  return <Button {...props} variant="outline" size="icon-sm" />;
}

export function SessionCalendarMonthsDropdown(props: DropdownProps) {
  const { months, goToMonth } = useDayPicker();
  return (
    <CalendarDropdown
      {...props}
      onValueChange={(value) => {
        const current = months[0]?.date ?? new Date();
        goToMonth(new Date(current.getFullYear(), Number(value), 1));
      }}
    />
  );
}

export function SessionCalendarYearsDropdown(props: DropdownProps) {
  const { months, goToMonth } = useDayPicker();
  return (
    <CalendarDropdown
      {...props}
      onValueChange={(value) => {
        const current = months[0]?.date ?? new Date();
        goToMonth(new Date(Number(value), current.getMonth(), 1));
      }}
    />
  );
}
