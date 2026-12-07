import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../..", import.meta.url));
const manifest = JSON.parse(
  readFileSync(resolve(project, "package.json"), "utf8"),
);
// Cargo.lock 由 Cargo 生成；按 package 表读取实际解析版本，不比较声明范围。
const locked = readFileSync(resolve(project, "src-tauri/Cargo.lock"), "utf8")
  .split(/^\[\[package\]\]\s*$/m)
  .slice(1)
  .map((block) => ({
    name: block.match(/^name = "([^"]+)"/m)?.[1],
    version: block.match(/^version = "([^"]+)"/m)?.[1],
  }));
const packages = Object.keys(manifest.dependencies).filter(
  (name) =>
    name === "@tauri-apps/api" || name.startsWith("@tauri-apps/plugin-"),
);
const release = (version) =>
  version?.match(/^(\d+\.\d+)\.\d+(?:[-+].*)?$/)?.[1];
const apiVersion = JSON.parse(
  readFileSync(
    resolve(project, "node_modules/@tauri-apps/api/package.json"),
    "utf8",
  ),
).version;

test("Tauri 版本检查覆盖核心 API", () => {
  assert.ok(packages.includes("@tauri-apps/api"));
});

for (const name of packages) {
  test(`${name} 与 Rust 锁定依赖保持相同主次版本`, () => {
    const crate =
      name === "@tauri-apps/api"
        ? "tauri"
        : name.replace("@tauri-apps/", "tauri-");
    const matches = locked.filter((entry) => entry.name === crate);
    assert.equal(matches.length, 1, `${crate}: expected one locked version`);
    const npm = JSON.parse(
      readFileSync(
        resolve(project, "node_modules", name, "package.json"),
        "utf8",
      ),
    ).version;
    const cargo = matches[0].version;
    assert.ok(release(npm), `${name}: invalid npm version ${npm}`);
    assert.ok(release(cargo), `${crate}: invalid Cargo version ${cargo}`);
    assert.equal(
      release(npm),
      release(cargo),
      `${name}@${npm} does not match ${crate}@${cargo}; update both lockfiles together`,
    );
    if (name !== "@tauri-apps/api") {
      // 检查插件实际解析的 API，避免顶层版本一致但传递依赖另装新版。
      const pluginRequire = createRequire(
        resolve(project, "node_modules", name, "package.json"),
      );
      const pluginApi = pluginRequire("@tauri-apps/api/package.json").version;
      assert.equal(pluginApi, apiVersion, `${name}: duplicate Tauri API`);
    }
  });
}
