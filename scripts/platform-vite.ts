import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { parseSync, type Plugin } from "vite";

import {
  ignoredRoutes,
  platformManifest,
  projectRoot,
  sourceIncluded,
  supports,
} from "./platforms.mjs";

const slash = (value: string) => value.replaceAll("\\", "/");
const bindingsPath = slash(resolve(projectRoot, "src/bindings.ts"));

// Specta 将全部命令放进同一个对象。构建时按属性导出原函数，
// 让打包器按实际调用裁剪命令，开发环境仍使用完整的生成文件。
function splitBindingCommands(source: string) {
  const { program, errors } = parseSync("bindings.ts", source);
  if (errors.length) throw new Error(errors[0].message);
  for (const statement of program.body) {
    if (
      statement.type !== "ExportNamedDeclaration" ||
      statement.declaration?.type !== "VariableDeclaration"
    )
      continue;
    const [declaration] = statement.declaration.declarations;
    if (
      declaration.id.type !== "Identifier" ||
      declaration.id.name !== "commands" ||
      declaration.init?.type !== "ObjectExpression"
    )
      continue;
    const exports = declaration.init.properties.map((property) => {
      if (
        property.type !== "Property" ||
        property.computed ||
        property.key.type !== "Identifier" ||
        property.value.type !== "ArrowFunctionExpression"
      )
        throw new Error("Unexpected Specta command definition");
      const { start, end } = property.value;
      return `export const ${property.key.name} = ${source.slice(start, end)};`;
    });
    return (
      source.slice(0, statement.start) +
      exports.join("\n") +
      source.slice(statement.end)
    );
  }
  throw new Error("Missing Specta commands export");
}

export function platformAliases(target: string | null) {
  const replacements: Record<string, string> = {};
  if (!target) return replacements;
  if (!supports(target, "desktopWindowChrome"))
    replacements["~/features/navigation/window-chrome/integration"] =
      "src/app/platform/without-window-chrome.tsx";
  if (!supports(target, "selectionTranslation")) {
    replacements["~/lib/ipc/selection"] =
      "src/app/platform/without-selection-ipc.ts";
    replacements["~/features/translation/selection/integration"] =
      "src/app/platform/without-selection.tsx";
  }
  if (!supports(target, "agentSessions")) {
    replacements["~/lib/ipc/agent-sessions"] =
      "src/app/platform/without-agent-sessions.ts";
    replacements["~/features/agent-sessions/AgentCacheSetting"] =
      "src/app/platform/without-agent-cache.ts";
  }
  if (target !== "ios" && target !== "android")
    replacements["~/features/navigation/MobileBackNavigation"] =
      "src/app/platform/without-mobile-navigation.tsx";
  if (!supports(target, "mcp")) {
    replacements["~/features/mcp/integration"] =
      "src/app/platform/without-mcp.tsx";
    replacements["~/features/mcp/status"] =
      "src/app/platform/without-mcp-status.tsx";
    replacements["~/features/mcp/McpStatusEntry"] =
      "src/app/platform/without-mcp-status.tsx";
  }
  if (!supports(target, "lan")) {
    replacements["~/features/lan-transfer/status"] =
      "src/app/platform/without-lan-status.tsx";
    replacements["~/features/lan-transfer/LanStatusBadge"] =
      "src/app/platform/without-lan-status.tsx";
  }
  if (target === "android") {
    replacements["~/features/updater/controller"] =
      "src/features/updater/mobile-controller.ts";
  } else if (!supports(target, "desktopSettings")) {
    replacements["~/features/updater/integration"] =
      "src/app/platform/without-updater.tsx";
    replacements["~/features/settings/DesktopSettings"] =
      "src/app/platform/without-desktop-settings.tsx";
  }
  if (!supports(target, "rsync"))
    replacements["~/features/ssh-sftp/rsync/integration"] =
      "src/app/platform/without-rsync.tsx";
  if (!supports(target, "poetryLocal")) {
    replacements["~/features/poetry/components/PoetryLocalManagement"] =
      "src/app/platform/without-poetry-local.tsx";
    replacements["~/features/poetry/hooks/use-poetry-local-data"] =
      "src/app/platform/without-poetry-local-data.ts";
  }
  return Object.fromEntries(
    Object.entries(replacements).map(([key, file]) => [
      key,
      resolve(projectRoot, file),
    ]),
  );
}

export function platformRouteOptions(target: string | null) {
  if (!target) return {};
  // Router 的忽略表达式匹配目录项名称，不接收完整相对路径。
  const excluded = ignoredRoutes(target).map((name: string) =>
    name
      .split("/")
      .at(-1)!
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  return {
    generatedRouteTree: `.tanstack/platform/${target}/routeTree.gen.ts`,
    routeFileIgnorePattern: excluded.length
      ? `(?:^|/)(?:${excluded.join("|")})$`
      : undefined,
  };
}

export function platformBuildPlugin(target: string | null): Plugin {
  const excluded = target
    ? ignoredRoutes(target).map((route: string) => `src/routes/${route}`)
    : [];
  return {
    name: "mftp-platform-build",
    enforce: "pre",
    transform: {
      filter: { id: /[/\\]src[/\\]bindings\.ts(?:\?commands)?$/ },
      handler(source, id) {
        if (!target || slash(id.split("?")[0]) !== bindingsPath) return;
        // 保持现有 commands.xxx 调用方式，ES 模块命名空间支持静态引用分析。
        return id.endsWith("?commands")
          ? splitBindingCommands(source)
          : 'export * as commands from "./bindings.ts?commands";';
      },
    },
    config() {
      if (!target) return;
      const publicDir = join(
        projectRoot,
        ".tanstack",
        "platform",
        target,
        "public",
      );
      rmSync(publicDir, { recursive: true, force: true });
      mkdirSync(publicDir, { recursive: true });
      for (const resource of platformManifest.resources)
        cpSync(
          join(projectRoot, "public", resource),
          join(publicDir, resource),
          { recursive: true },
        );
      return { publicDir };
    },
    generateBundle(_options, bundle) {
      if (!target) return;
      // 通用依赖会在模块顶层调用 React，反向导入会导致 WebView 启动时读取未初始化的导出。
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk" || chunk.name !== "vendor-react") continue;
        for (const file of chunk.imports) {
          const dependency = bundle[file];
          if (dependency?.type === "chunk" && dependency.name === "vendor")
            this.error("vendor-react must not import the shared vendor chunk");
        }
      }
      const modulePaths = Object.values(bundle)
        .flatMap((item) =>
          item.type === "chunk" ? Object.keys(item.modules) : [],
        )
        .map((id) => slash(relative(projectRoot, id.split("?")[0])));
      const modules = [...new Set(modulePaths)].sort();
      const forbidden = modules.filter(
        (name) => !sourceIncluded(target, name) || excluded.includes(name),
      );
      if (forbidden.length)
        this.error(
          `Unsupported ${target} modules in bundle:\n${forbidden.join("\n")}`,
        );
      const report = {
        platform: target,
        capabilities: Object.keys(platformManifest.capabilities).filter((key) =>
          supports(target, key),
        ),
        excludedRoutes: ignoredRoutes(target),
        modules,
        files: Object.values(bundle).map((item) => ({
          name: item.fileName,
          bytes: Buffer.byteLength(
            item.type === "chunk" ? item.code : item.source,
          ),
        })),
      };
      const reportPath = join(
        projectRoot,
        ".tanstack",
        "reports",
        `${target}.json`,
      );
      mkdirSync(dirname(reportPath), { recursive: true });
      writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
      this.emitFile({
        type: "asset",
        fileName: "build-platform.json",
        source: JSON.stringify({
          platform: target,
          capabilities: report.capabilities,
        }),
      });
    },
  };
}
