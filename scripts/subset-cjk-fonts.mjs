/**
 * 生成中文子集字体。
 *
 * 霞鹜文楷以 GB2312 一级常用字（3755 字）、常用中文标点及本仓库中文界面文案
 * (`src/locales/zh-CN/messages.po`) 出现字符的并集生成子集；
 * 超出该集合的生僻字由 CSS font stack 回退到系统字体，
 * 因此不必把三万字的全量字库打进安装包。
 *
 * 依赖 python3 + fonttools + brotli（`pip install fonttools brotli`，或通过
 * `PYTHON=/path/to/python` 指定解释器）。
 * 用法：`pnpm fonts:subset`。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const project = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const python = process.env.PYTHON ?? "python3";
const source = path.join(
  project,
  "node_modules/@fontsource/lxgw-wenkai/files/lxgw-wenkai-latin-500-normal.woff2",
);
const localeCatalog = path.join(project, "src/locales/zh-CN/messages.po");
const output = path.join(project, "src/assets/fonts/lxgw-wenkai-cjk-500.woff2");

const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "mftp-cjk-"));
const charsetFile = path.join(workdir, "charset.txt");
execFileSync(
  python,
  [
    "-c",
    [
      "import sys",
      "chars = set()",
      "# GB2312 punctuation & symbols (rows 0xA1-0xA3) and Level-1 common Hanzi (rows 0xB0-0xD7, 3755 chars).",
      "for b1 in list(range(0xA1, 0xA4)) + list(range(0xB0, 0xD8)):",
      "    for b2 in range(0xA1, 0xFF):",
      "        try:",
      "            ch = bytes([b1, b2]).decode('gb2312')",
      "            chars.add(ch)",
      "        except UnicodeDecodeError:",
      "            pass",
      "# Common CJK punctuation and fullwidth forms.",
      "for cp in list(range(0x2010, 0x2028)) + list(range(0x3000, 0x3040)) + list(range(0xFF01, 0xFF5F)):",
      "    chars.add(chr(cp))",
      "# Include every non-ASCII character used in the Chinese UI catalog.",
      "for ch in open(sys.argv[1], encoding='utf-8').read():",
      "    if ord(ch) >= 0x80:",
      "        chars.add(ch)",
      "open(sys.argv[2], 'w', encoding='utf-8').write(''.join(sorted(chars)))",
    ].join("\n"),
    localeCatalog,
    charsetFile,
  ],
  { stdio: "inherit" },
);

execFileSync(
  python,
  [
    "-m",
    "fontTools.subset",
    source,
    `--text-file=${charsetFile}`,
    "--layout-features=*",
    "--flavor=woff2",
    `--output-file=${output}`,
  ],
  { stdio: "inherit" },
);

fs.rmSync(workdir, { recursive: true, force: true });
const size = fs.statSync(output).size;
console.log(
  `已生成 ${path.relative(project, output)}：${(size / 1024 / 1024).toFixed(2)} MB`,
);
