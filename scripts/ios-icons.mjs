import { execFileSync } from "node:child_process";
import {
  accessSync,
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const apple = join(root, "src-tauri/gen/apple");
const composerIcon = "../../icons/ios/AppIcon.icon";
const composerAssets = join(apple, composerIcon, "Assets");
const projectPath = join(apple, "project.yml");
const plistPath = join(apple, "mftp_iOS/Info.plist");

function refreshOriginalArtwork() {
  const require = createRequire(import.meta.url);
  const cli = require.resolve("@tauri-apps/cli/tauri.js");
  const work = mkdtempSync(join(tmpdir(), "mftp-ios-icons-"));
  try {
    const images = ["light", "dark"].map((theme) => {
      const output = join(work, theme);
      execFileSync(
        process.execPath,
        [
          cli,
          "icon",
          join(root, `src-tauri/icons/source/app-${theme}-icon.png`),
          "--output",
          output,
        ],
        { cwd: root, stdio: "inherit" },
      );
      const image = join(output, "ios/AppIcon-512@2x.png");
      accessSync(image);
      return [theme, image];
    });
    for (const [theme, image] of images) {
      copyFileSync(image, join(composerAssets, `AppIcon-${theme}.png`));
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function syncProjectConfiguration() {
  const project = readFileSync(projectPath, "utf8").replace(
    /\n[ \t]*# mftp app-icon(-build)?:begin\n[\s\S]*?\n[ \t]*# mftp app-icon\1:end/g,
    "",
  );
  const resources = /^ {6}- path: Assets\.xcassets$/m;
  const settings = /^ {8}ENABLE_BITCODE: false$/m;
  if (!resources.test(project) || !settings.test(project)) {
    throw new Error("iOS target resources or build settings were not found");
  }
  writeFileSync(
    projectPath,
    project
      .replace(
        resources,
        `$&\n      # mftp app-icon:begin\n      - path: ${composerIcon}\n        buildPhase: resources\n      # mftp app-icon:end`,
      )
      .replace(
        settings,
        "$&\n        # mftp app-icon-build:begin\n        ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon\n        # mftp app-icon-build:end",
      ),
  );

  const plist = JSON.parse(
    execFileSync("plutil", ["-convert", "json", "-o", "-", plistPath], {
      encoding: "utf8",
    }),
  );
  for (const key of ["CFBundleIcons", "CFBundleIcons~ipad"]) {
    if (Object.hasOwn(plist, key)) {
      execFileSync("plutil", ["-remove", key, plistPath]);
    }
  }
}

accessSync(join(apple, composerIcon, "icon.json"));
accessSync(join(composerAssets, "AppIcon-tinted.png"));
refreshOriginalArtwork();
syncProjectConfiguration();
console.log("iOS layered app icon configuration restored.");
