import { msg } from "@lingui/core/macro";

export const languages = [
  {
    value: "auto",
    label: msg({
      message: "自动",
      comment: "翻译语言选择器，自动识别原文或自动决定译文语言",
    }),
  },
  { value: "zh-CN", label: msg`中文（简体）` },
  { value: "en", label: msg`英语` },
  { value: "ja", label: msg`日语` },
  { value: "ko", label: msg`韩语` },
  { value: "fr", label: msg`法语` },
  { value: "de", label: msg`德语` },
] as const;

export type Language = (typeof languages)[number]["value"];
