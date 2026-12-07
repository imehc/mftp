import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";

const project = fileURLToPath(new URL("../..", import.meta.url));
const eslint = new ESLint({
  cwd: project,
  overrideConfig: {
    languageOptions: {
      parserOptions: {
        // lintText 会反复替换同一路径的内存源码；CI 单次优化会复用磁盘程序，
        // 后续转为隔离程序并丢失依赖类型，因此这里需要可更新的类型程序。
        disallowAutomaticSingleRunInference: true,
      },
    },
  },
});
const rule = "@typescript-eslint/no-deprecated";

test("弃用调用作为错误阻止，当前替代 API 可通过", async () => {
  // 使用实际项目文件作为类型检查入口，lintText 不会覆盖该文件。
  const filePath = resolve(project, "src/lib/format.ts");
  const [deprecated] = await eslint.lintText(
    'import { z } from "zod";\n\nexport const schema = z.number().finite();\nexport const id = z.string().uuid();\n',
    { filePath },
  );
  assert.equal(deprecated.fatalErrorCount, 0);
  assert.equal(deprecated.errorCount, 2);
  assert.ok(
    deprecated.messages.every(
      (message) => message.ruleId === rule && message.severity === 2,
    ),
  );
  const [current] = await eslint.lintText(
    'import { z } from "zod";\n\nexport const schema = z.number();\nexport const id = z.uuid();\n',
    { filePath },
  );
  assert.equal(current.errorCount, 0);
  assert.equal(current.warningCount, 0);
});

test("库类型中的弃用配置字段也会阻止", async () => {
  const filePath = resolve(project, "src/lib/format.ts");
  const [deprecated] = await eslint.lintText(
    'import type { ConversionVideoOptions } from "mediabunny";\n\nexport const video: ConversionVideoOptions = { bitrate: 128000 };\n',
    { filePath },
  );
  assert.equal(deprecated.errorCount, 1);
  assert.equal(deprecated.messages[0].ruleId, rule);
  const [current] = await eslint.lintText(
    'import { type ConversionVideoOptions, Quality } from "mediabunny";\n\nexport const video: ConversionVideoOptions = { quality: new Quality({ bitrate: 128000 }) };\n',
    { filePath },
  );
  assert.equal(current.errorCount, 0);
  assert.equal(current.warningCount, 0);
});

test("前端、构建脚本、工程检查及根配置启用同一弃用规则", async () => {
  for (const file of [
    "src/features/settings/DisplaySizeSettings.tsx",
    "scripts/platform-vite.ts",
    "scripts/build-frontend.mjs",
    "tests/checks/deprecated-api.test.mjs",
    "eslint.config.js",
    "commitlint.config.mjs",
    "lingui.config.ts",
  ]) {
    const config = await eslint.calculateConfigForFile(resolve(project, file));
    assert.equal(config?.rules[rule][0], 2, file);
    assert.equal(
      config?.languageOptions.parserOptions.project,
      "./tsconfig.eslint.json",
      file,
    );
  }
  assert.equal(
    await eslint.isPathIgnored(resolve(project, "src/bindings.ts")),
    true,
  );
});
