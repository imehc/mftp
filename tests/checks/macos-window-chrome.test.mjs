import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test(
  "macOS 顶部适配用内存视图验证初次重排、全屏阶段与 KVO 生命周期",
  { skip: process.platform !== "darwin" },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), "mftp-window-chrome-test-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const binary = join(dir, "window-chrome");
    const fixture = fileURLToPath(
      new URL("./fixtures/window-chrome.m", import.meta.url),
    );
    execFileSync(
      "xcrun",
      [
        "clang",
        "-fobjc-arc",
        "-Werror",
        "-mmacosx-version-min=10.15",
        fixture,
        "-framework",
        "AppKit",
        "-o",
        binary,
      ],
      { stdio: "inherit" },
    );
    execFileSync(binary, { stdio: "inherit" });
  },
);
