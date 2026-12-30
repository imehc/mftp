import type { ComponentProps } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupInput } from "~/components/ui/input-group";

/** 液态模式组合共享字段材质，其余材质保留原生输入节点及原有样式。 */
export default function McpTextInput({
  className,
  ...props
}: ComponentProps<typeof Input>) {
  const liquid = useLiquidMaterialEffects();
  if (!liquid) return <Input className={className} {...props} />;

  return (
    <InputGroup data-mcp-text-field="" className={className}>
      <InputGroupInput className={className} {...props} />
    </InputGroup>
  );
}
