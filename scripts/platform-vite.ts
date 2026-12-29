import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import type { Plugin } from "vite";

import {
  ignoredRoutes,
  platformManifest,
  projectRoot,
  sourceIncluded,
  supports,
} from "./platforms.mjs";

const slash = (value: string) => value.replaceAll("\\", "/");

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
      const modules = [
        ...new Set(
          Object.values(bundle).flatMap((item) =>
            item.type === "chunk" ? Object.keys(item.modules) : [],
          ),
        ),
      ]
        .map((id) => slash(relative(projectRoot, id.split("?")[0])))
        .sort();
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
