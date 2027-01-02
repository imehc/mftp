import { Trans } from "@lingui/react/macro";

import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useSettingsStore } from "~/store/settings";

export function HostAuthTabs({
  value,
  onChange,
}: {
  value: "password" | "key";
  onChange: (value: "password" | "key") => void;
}) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return (
    <Tabs
      value={value}
      onValueChange={(v) => {
        if (v === "password" || v === "key") onChange(v);
      }}
      className="gap-0"
    >
      <TabsList
        size={liquid ? "md" : undefined}
        className="grid w-full grid-cols-2"
      >
        <TabsTrigger value="password">
          <Trans>密码</Trans>
        </TabsTrigger>
        <TabsTrigger value="key">
          <Trans>密钥</Trans>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
