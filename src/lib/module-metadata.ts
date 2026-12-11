import platformManifest from "../../config/platform-capabilities.json";

/**
 * 模块清单：首页入口、平台能力与「上次使用的工具」恢复的唯一来源。
 *
 * 之前 `TOOL_ROUTES`（settings store）和首页入口各自维护一份 ID 清单，
 * 新增入口要改多处且容易漏。这里只描述稳定 ID／平台／是否可恢复，
 * 图标与页面组合仍留在 UI 层，标题仍走 Lingui。
 */
export type ModulePlatform =
  "desktop" | "macos" | "windows" | "linux" | "android" | "ios" | "mobile";

export type ModuleDomain = "connect" | "dev" | "personal" | "leisure";

export interface ModuleMetadata {
  /** 稳定模块 id：与文件路由、首页入口 id 一致。 */
  id: string;
  /** 逻辑心智域：桌面分组侧栏、概览页与命令面板共用此单一真相源。 */
  domain: ModuleDomain;
  /** 参与「上次使用的工具」恢复的路由 id；纯游戏等入口为 null。 */
  tool: string | null;
  /** 可用平台；省略表示全平台。 */
  platforms?: readonly ModulePlatform[];
}

export const modules = [
  { id: "ssh-sftp", domain: "connect", tool: "ssh-sftp" },
  {
    id: "lan-transfer",
    domain: "connect",
    tool: "lan-transfer",
    platforms: platformManifest.capabilities.lan.platforms as ModulePlatform[],
  },
  { id: "crypto", domain: "dev", tool: "crypto" },
  { id: "media-compress", domain: "dev", tool: "media-compress" },
  { id: "formatter", domain: "dev", tool: "formatter" },
  { id: "translation", domain: "dev", tool: "translation" },
  { id: "vault", domain: "personal", tool: "vault" },
  { id: "todo", domain: "personal", tool: "todo" },
  {
    id: "agent-sessions",
    domain: "dev",
    tool: "agent-sessions",
    platforms: platformManifest.capabilities.agentSessions
      .platforms as ModulePlatform[],
  },
  {
    id: "mcp",
    domain: "dev",
    tool: null,
    platforms: platformManifest.capabilities.mcp.platforms as ModulePlatform[],
  },
  { id: "library", domain: "leisure", tool: "library" },
  { id: "music", domain: "leisure", tool: "music" },
  { id: "billiards", domain: "leisure", tool: null },
  { id: "gomoku", domain: "leisure", tool: null },
  { id: "reversi", domain: "leisure", tool: null },
  { id: "go", domain: "leisure", tool: null },
  { id: "xiangqi", domain: "leisure", tool: null },
  { id: "chess", domain: "leisure", tool: null },
  { id: "junqi", domain: "leisure", tool: null },
  { id: "magic-cube", domain: "leisure", tool: null },
  { id: "sliding-puzzle", domain: "leisure", tool: null },
] as const satisfies readonly ModuleMetadata[];

export type ModuleId = (typeof modules)[number]["id"];

export function isModuleId(value: unknown): value is ModuleId {
  return modules.some((entry) => entry.id === value);
}

/** 可恢复工具路由；类型从清单推导，声明了 `tool` 的条目才会出现在这里。 */
export type ToolRoute = Extract<
  (typeof modules)[number],
  { tool: string }
>["tool"];

export const TOOL_ROUTES: readonly ToolRoute[] = modules
  .map((entry) => entry.tool)
  .filter((tool): tool is ToolRoute => tool !== null);

export function moduleMetadata(id: string) {
  return modules.find((entry) => entry.id === id);
}

export function moduleForTool(tool: string) {
  return modules.find((entry) => entry.tool === tool);
}

/**
 * 入口 id → 可恢复工具路由。
 *
 * `tool` 字段声明为 `string | null` 以便清单用 `satisfies` 校验，取值域由
 * 上面的常量元组保证与 `ToolRoute` 同源，这里只做收窄。
 */
export function toolRouteOf(id: ModuleId): ToolRoute | null {
  return (moduleMetadata(id)?.tool ?? null) as ToolRoute | null;
}

/** 模块在当前平台是否可用；未登记平台的模块视为全平台。 */
export function moduleAvailableOn(
  module: ModuleMetadata,
  platform: ModulePlatform,
): boolean {
  const group = ["macos", "windows", "linux"].includes(platform)
    ? "desktop"
    : platform;
  return (
    !module.platforms ||
    module.platforms.includes(platform) ||
    module.platforms.includes(group as ModulePlatform)
  );
}
