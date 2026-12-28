import type {
  McpCredential,
  McpModuleInfo,
  McpPermission,
  McpToolInfo,
  ModuleGrant,
} from "~/bindings";

export const ALL_MODULES = "*";

export type PermissionSummary = "all" | "some" | "none";

export function changePermission(
  current: ModuleGrant,
  permission: keyof ModuleGrant,
  enabled: boolean,
): ModuleGrant {
  const next = { ...current, [permission]: enabled };
  next.write = next.read && next.write;
  next.delete = next.write && next.delete;
  return next;
}

/** 编辑器初始授权：新建默认只读服务端已开放模块，编辑保留已有分模块授权。 */
export function initialGrants(
  credential: McpCredential | null,
  modules: readonly Pick<McpModuleInfo, "id">[],
  enabledModules: readonly string[],
): Record<string, ModuleGrant> {
  if (!credential) {
    return Object.fromEntries(
      modules
        .filter((module) => enabledModules.includes(module.id))
        .map((module) => [
          module.id,
          { read: true, write: false, delete: false },
        ]),
    );
  }
  const global = credential.grants[ALL_MODULES];
  const grants: Record<string, ModuleGrant> = {};
  for (const module of modules) {
    const grant = credential.grants[module.id] ?? global;
    if (grant) grants[module.id] = { ...grant };
  }
  return grants;
}

export function summarizePermission(
  grants: Record<string, ModuleGrant>,
  key: keyof ModuleGrant,
): PermissionSummary {
  const values = Object.values(grants);
  if (!values.length) return "none";
  const enabled = values.filter((grant) => grant[key]).length;
  if (enabled === 0) return "none";
  return enabled === values.length ? "all" : "some";
}

export function availableTools<
  Module extends { id: string; tools: readonly McpToolInfo[] },
>(
  modules: readonly Module[],
  grants: Record<string, ModuleGrant>,
  enabledModules: readonly string[],
): Module[] {
  return modules
    .filter(
      (module) => enabledModules.includes(module.id) && grants[module.id]?.read,
    )
    .map((module) => {
      const grant = grants[module.id];
      return {
        ...module,
        tools: module.tools.filter((tool) =>
          allowsTool(tool.permission, grant),
        ) as Module["tools"],
      };
    })
    .filter((module) => module.tools.length > 0);
}

function allowsTool(permission: McpPermission, grant: ModuleGrant) {
  if (!grant.read) return false;
  if (permission === "read") return true;
  if (permission === "write") return grant.write;
  return grant.write && grant.delete;
}
