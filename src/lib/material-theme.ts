export const materials = ["standard", "frosted", "liquid"] as const;

export type Material = (typeof materials)[number];

export function resolveMaterial(value: unknown): Material {
  return value === "frosted" || value === "liquid" ? value : "standard";
}

/** 标准模式完全移除材质作用域，保留各配色原有的样式。 */
export function applyMaterial(value: unknown) {
  const material = resolveMaterial(value);
  const root = document.documentElement;
  if (material === "standard") root.removeAttribute("data-material");
  else root.setAttribute("data-material", material);
}
