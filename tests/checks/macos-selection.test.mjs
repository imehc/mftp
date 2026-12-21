import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test(
  "macOS 原生划词用内存夹具验证网页选区、键盘扩选、鼠标手势和监听生命周期",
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
