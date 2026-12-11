import { useLingui } from "@lingui/react/macro";
import { ArrowRight, Search, X } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/components/ui/input-group";

export default function MusicSearch({
  value,
  change,
  submit,
}: {
  value: string;
  change: (value: string) => void;
  submit: (keyword: string) => void;
}) {
  const { t } = useLingui();
  return (
    <form
      role="search"
      className="min-w-0 flex-1 lg:max-w-xl"
      onSubmit={(event) => {
        event.preventDefault();
        submit(value.trim());
      }}
    >
      <InputGroup>
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={value}
          maxLength={300}
          onChange={(event) => {
            const next = event.target.value;
            change(next);
            if (!next) submit("");
          }}
          placeholder={t({
            message: "搜索歌曲或粘贴 B站链接 / BV号",
            comment: "音乐搜索框提示，同时支持粘贴 B站视频链接或 BV号直达分集",
          })}
          aria-label={t({ message: "搜索歌曲" })}
        />
        <InputGroupAddon align="inline-end">
          {value ? (
            <InputGroupButton
              size="icon-xs"
              aria-label={t({ message: "清除搜索" })}
              onClick={() => {
                change("");
                submit("");
              }}
            >
              <X />
            </InputGroupButton>
          ) : null}
          <InputGroupButton
            type="submit"
            size="icon-xs"
            disabled={!value.trim()}
            aria-label={t({ message: "搜索" })}
          >
            <ArrowRight />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
