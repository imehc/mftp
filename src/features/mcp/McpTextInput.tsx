import type { ComponentProps } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupInput } from "~/components/ui/input-group";
import { useLiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { MaterialInput } from "~/components/workbench/MaterialInput";

/** 已接入页面保持字段节点稳定；其他入口保留原来的材质路径。 */
export default function McpTextInput(props: ComponentProps<typeof Input>) {
  const page = useLiquidPageScope();
  const liquid = useLiquidMaterialEffects();
  if (page) return <MaterialInput desktopOnly {...props} />;
  if (!liquid) return <Input {...props} />;
  return (
    <InputGroup data-mcp-text-field="" className={props.className}>
      <InputGroupInput {...props} />
    </InputGroup>
  );
}
