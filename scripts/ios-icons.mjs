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
const xcassetsIconSet = join(apple, "Assets.xcassets/AppIcon.appiconset");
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
      const dest = join(composerAssets, `AppIcon-${theme}.png`);
      copyFileSync(image, dest);
      optimizeRgbIconPng(dest);
      copyFileSync(dest, join(xcassetsIconSet, `AppIcon-${theme}.png`));
    }
    optimizeTintedIconPng(join(composerAssets, "AppIcon-tinted.png"));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function optimizeRgbIconPng(filePath) {
  // High-frequency sensor/dither noise across 1024x1024 RGB icons defeats
  // actool's LZFSE/ZIP compression across the 6 compiled iPhone/iPad renditions.
  // Quantizing to an adaptive 256-color palette preserves icon sharpness while
  // cutting Assets.car by ~6 MB.
  execFileSync(
    "uv",
    [
      "run",
      "--with",
      "pillow",
      "python3",
      "-c",
      [
        "import sys",
        "from PIL import Image",
        "p = sys.argv[1]",
        "im = Image.open(p).convert('RGB')",
        "q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)",
        "q.save(p, optimize=True)",
      ].join("\n"),
      filePath,
    ],
    { cwd: root, stdio: "inherit" },
  );
}

function optimizeTintedIconPng(filePath) {
  // Keep PNG color type 4 (LA: grayscale + alpha) required by iOS tinted icons.
  execFileSync(
    "uv",
    [
      "run",
      "--with",
      "pillow",
      "python3",
      "-c",
      [
        "import sys",
        "from PIL import Image",
        "p = sys.argv[1]",
        "im = Image.open(p).convert('LA')",
        "l, a = im.split()",
        "l = l.point(lambda v: (v & 0xF8) | (v >> 5))",
        "a = a.point(lambda v: 0 if v < 4 else (255 if v > 251 else ((v & 0xF8) | (v >> 5))))",
        "Image.merge('LA', (l, a)).save(p, optimize=True)",
      ].join("\n"),
      filePath,
    ],
    { cwd: root, stdio: "inherit" },
  );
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
        "$&\n        # mftp app-icon-build:begin\n        ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon\n        ASSETCATALOG_COMPILER_OPTIMIZATION: space\n        # mftp app-icon-build:end",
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
