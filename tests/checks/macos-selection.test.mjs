import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test(
  "macOS 读取 Chrome 文档选区并按前台会话启用辅助功能",
  {
    skip: process.platform !== "darwin",
  },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), "mftp-selection-ax-test-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const binary = join(dir, "selection-ax");
    const fixture = fileURLToPath(
      new URL("./fixtures/selection-ax.m", import.meta.url),
    );
    execFileSync(
      "xcrun",
      [
        "clang",
        "-fobjc-arc",
        "-Werror",
        "-Wunguarded-availability",
        "-mmacosx-version-min=10.15",
        fixture,
        "-framework",
        "AppKit",
        "-framework",
        "ApplicationServices",
        "-o",
        binary,
      ],
      { stdio: "inherit" },
    );
    execFileSync(binary, { stdio: "inherit" });
  },
);
