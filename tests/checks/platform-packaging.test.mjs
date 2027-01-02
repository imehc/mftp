import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { build } from "vite";

import { platformBuildPlugin } from "../../scripts/platform-vite.ts";
import {
  buildPlatform,
  normalizePlatform,
  platformManifest,
  projectRoot,
  sourceIncluded,
  supports,
} from "../../scripts/platforms.mjs";

test("生产构建只打包入口引用的 Specta 命令", async () => {
  // 只运行实际构建的转换钩子，避免覆盖平台资源目录和报告。
  const { name, enforce, transform } = platformBuildPlugin("macos");
  const [bundle] = await build({
    root: projectRoot,
    configFile: false,
    logLevel: "silent",
    plugins: [{ name, enforce, transform }],
    resolve: { alias: { "~": join(projectRoot, "src") } },
    build: {
      write: false,
      lib: {
        entry: join(projectRoot, "src/lib/ipc/filesystem.ts"),
        formats: ["es"],
      },
      rolldownOptions: { external: ["@tauri-apps/api/core"] },
    },
  });
  const code = bundle.output.map((chunk) => chunk.code).join("\n");
  assert.match(code, /\bfilesystem_pick_files\b/);
  assert.match(code, /\bfilesystem_save_file\b/);
  assert.doesNotMatch(code, /\bapp_data_reset\b/);
});

test("原生目标优先且拒绝冲突平台", () => {
  assert.equal(normalizePlatform("aarch64-linux-android"), "android");
  assert.equal(normalizePlatform("aarch64-apple-ios-sim"), "ios");
  assert.equal(
    buildPlatform({ TAURI_ENV_PLATFORM: "ios" }, undefined, "darwin"),
    "ios",
  );
  assert.throws(
    () => buildPlatform({ TAURI_ENV_PLATFORM: "ios" }, "android"),
    /mismatch/,
  );
  assert.throws(() => buildPlatform({}, "unknown"), /Unsupported/);
  assert.equal(buildPlatform({}, undefined, "win32"), "windows");
});

test("五个目标的路由和源模块矩阵与原生配置一致", () => {
  for (const target of platformManifest.targets) {
    const config = JSON.parse(
      readFileSync(
        join(projectRoot, `src-tauri/tauri.${target}.conf.json`),
        "utf8",
      ),
    );
    assert.equal(config.build.frontendDist, `../dist/${target}`);
    assert.equal(supports(target, "lan"), !["android", "ios"].includes(target));
    // 布局是窗口尺寸能力，移动/桌面后缀不是全局排除规则。
    assert.equal(
      sourceIncluded(
        target,
        "src/features/navigation/NavigationRail.desktop.tsx",
      ),
      true,
    );
  }
});

test("划词页面、IPC 和浮窗权限仅随 macOS 与 Windows 提供", () => {
  for (const target of platformManifest.targets) {
    const expected = target === "macos" || target === "windows";
    assert.equal(supports(target, "selectionTranslation"), expected);
    assert.equal(sourceIncluded(target, "src/lib/ipc/selection.ts"), expected);
    for (const file of ["selection.json", "selection-pending.json"]) {
      const capability = JSON.parse(
        readFileSync(join(projectRoot, "src-tauri/capabilities", file), "utf8"),
      );
      assert.equal(
        capability.platforms.includes(target === "macos" ? "macOS" : target),
        expected,
      );
    }
  }
});

test("rsync 能力只随 macOS/Linux 产物提供", () => {
  for (const target of platformManifest.targets) {
    const expected = target === "macos" || target === "linux";
    assert.equal(supports(target, "rsync"), expected);
    assert.equal(
      sourceIncluded(target, "src/features/ssh-sftp/rsync/integration.tsx"),
      expected,
    );
    assert.equal(
      sourceIncluded(target, "src/app/platform/without-rsync.tsx"),
      true,
    );
  }
  // SFTP 面板是共享入口，任何目标都保留；仅替换 rsync 装配模块。
  assert.equal(
    sourceIncluded(
      "android",
      "src/features/ssh-sftp/components/sftp/SftpPanel.tsx",
    ),
    true,
  );
});

test("本机会话检索的路由和实现仅随 macOS 产物提供", () => {
  for (const target of platformManifest.targets) {
    assert.equal(supports(target, "agentSessions"), target === "macos");
    assert.equal(
      sourceIncluded(
        target,
        "src/features/agent-sessions/AgentSessionsTool.tsx",
      ),
      target === "macos",
    );
  }
});

test("BT 模块在所有平台均已移除", () => {
  assert.equal("bt" in platformManifest.capabilities, false);
  for (const path of [
    "src/features/bt",
    "src/routes/tools/bt.tsx",
    "src/app/platform/without-bt.ts",
    "src/app/platform/without-bt-control.ts",
    "src-tauri/src/modules/bt",
    "src-tauri/src/adapters/bt.rs",
  ])
    assert.equal(existsSync(join(projectRoot, path)), false, path);
  assert.doesNotMatch(
    readFileSync(
      join(projectRoot, "src-tauri/src/app/registry/command_baseline.txt"),
      "utf8",
    ),
    /\bbt_\w+/,
  );
  assert.doesNotMatch(
    readFileSync(join(projectRoot, "src-tauri/Cargo.toml"), "utf8"),
    /\blibrqbit(?:-core)?\b/,
  );
});
