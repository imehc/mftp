import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { ColorTheme } from "~/lib/color-theme";
import type { Material } from "~/lib/material-theme";

type AppearanceOption = {
  label: MessageDescriptor;
  command: MessageDescriptor;
  keywords: string;
};

export const themeOptions: Record<ColorTheme, AppearanceOption> = {
  default: {
    label: msg`默认`,
    command: msg`主题：默认 Graphite`,
    keywords: "theme palette color graphite default 主题 配色 默认 石墨",
  },
  paper: {
    label: msg({ message: "暖纸", comment: "暖色纸张配色主题" }),
    command: msg`主题：暖纸 Paper`,
    keywords: "theme palette color paper warm 主题 配色 暖纸",
  },
  nordic: {
    label: msg({ message: "峡湾", comment: "冷静青灰配色主题" }),
    command: msg`主题：峡湾 Nordic`,
    keywords: "theme palette color nordic cyan slate 主题 配色 峡湾",
  },
  contrast: {
    label: msg({ message: "高对比", comment: "高对比无障碍配色主题" }),
    command: msg`主题：高对比`,
    keywords: "theme palette color contrast high a11y 主题 配色 高对比",
  },
  aurora: {
    label: msg`极光`,
    command: msg`主题：极光 Aurora`,
    keywords: "theme palette color aurora 主题 配色 极光",
  },
};

export const materialOptions: Record<Material, AppearanceOption> = {
  standard: {
    label: msg`标准`,
    command: msg`材质：标准`,
    keywords: "material standard 材质 标准",
  },
  frosted: {
    label: msg`磨砂玻璃`,
    command: msg`材质：磨砂玻璃`,
    keywords: "material frosted glass 材质 磨砂玻璃",
  },
  liquid: {
    label: msg`液态玻璃`,
    command: msg`材质：液态玻璃`,
    keywords: "material liquid glass 材质 液态玻璃",
  },
};
