import { cn } from "cn";
import type { ComponentProps } from "react";

import { Input } from "~/components/ui/input";
import { InputGroup } from "~/components/ui/input-group";
import { useSettingsStore } from "~/store/settings";

/** 组合已有字段材质，并在材质往返时保留同一个输入节点、焦点与草稿。 */
export function MaterialInput({
  className,
  ...props
}: ComponentProps<typeof Input>) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return (
    <InputGroup
      className={liquid ? className : undefined}
      role={liquid ? "group" : undefined}
      style={liquid ? undefined : { display: "contents" }}
    >
      <Input
        {...props}
        data-slot={liquid ? "input-group-control" : "input"}
        className={cn(
          className,
          liquid &&
            "flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 focus-visible:ring-0 disabled:bg-transparent aria-invalid:ring-0 dark:bg-transparent dark:disabled:bg-transparent",
        )}
      />
    </InputGroup>
  );
}
