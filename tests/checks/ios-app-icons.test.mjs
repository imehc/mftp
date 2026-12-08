import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const apple = new URL("../../src-tauri/gen/apple/", import.meta.url);
const composer = new URL(
  "../../src-tauri/icons/ios/AppIcon.icon/",
  import.meta.url,
);

test("iOS 主图标在原始浅色深色图与独立着色素材之间切换", () => {
  const icon = JSON.parse(readFileSync(new URL("icon.json", composer), "utf8"));
  assert.equal(icon["supported-platforms"].squares, "shared");
  const [originals, tinted] = icon.groups;
  const layers = [...originals.layers, ...tinted.layers];
  const images = [
    [undefined, "AppIcon-light.png"],
    ["dark", "AppIcon-dark.png"],
    ["tinted", "AppIcon-tinted.png"],
  ];
  assert.deepEqual(
    layers.map((layer) => layer["image-name"]),
    images.map(([, filename]) => filename),
  );
  const assets = new URL("Assets/", composer);
  assert.deepEqual(
    readdirSync(assets).sort(),
    images.map(([, name]) => name).sort(),
  );
  for (const [appearance, filename] of images) {
    for (const layer of layers) {
      const opacities = layer["opacity-specializations"];
      const specialization =
        opacities.find((opacity) => opacity.appearance === appearance) ??
        opacities.find((opacity) => opacity.appearance === undefined);
      assert.equal(
        specialization?.value,
        layer["image-name"] === filename ? 1 : 0,
      );
    }
  }
  assert.ok(originals.layers.every((layer) => layer.glass === false));
  assert.equal(originals.shadow.opacity, 0);
  assert.equal(originals.translucency.enabled, false);
  assert.equal(originals.specular, false);
  const image = readFileSync(new URL("AppIcon-tinted.png", assets));
  assert.equal(image.readUInt32BE(16), 1024);
  assert.equal(image.readUInt32BE(20), 1024);
  assert.equal(image[25], 4, "着色 PNG 必须带灰度与透明通道");
});

test("iOS 工程只接入一个由系统切换外观的主图标", () => {
  const project = readFileSync(new URL("project.yml", apple), "utf8");
  const generated = readFileSync(
    new URL("mftp.xcodeproj/project.pbxproj", apple),
    "utf8",
  );
  assert.match(
    project,
    /- path: \.\.\/\.\.\/icons\/ios\/AppIcon\.icon\n +buildPhase: resources/,
  );
  assert.match(project, /ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon$/m);
  assert.match(generated, /AppIcon\.icon in Resources/);
  assert.equal(
    existsSync(new URL("Assets.xcassets/AppIconDark.appiconset", apple)),
    false,
  );
  for (const path of ["project.yml", "mftp_iOS/Info.plist"]) {
    const text = readFileSync(new URL(path, apple), "utf8");
    assert.ok(!text.includes("CFBundleAlternateIcons"));
    assert.ok(!text.includes("ALTERNATE_APPICON_NAMES"));
  }
});
