import { useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { MousePointer2, Pin } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import type { SelectionCandidate } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";
import SettingChoice from "~/features/settings/SettingChoice";
import SettingsControl from "~/features/settings/SettingsControl";
import { describeError } from "~/lib/errors";
import {
  createSubscription,
  disposeSubscriptions,
} from "~/lib/event-subscription";
import {
  emitSelectionAppearance,
  listenTranslationEvent,
  SELECTION_CHANGED,
  SELECTION_MODEL,
  SELECTION_STATUS,
  SELECTION_TOOL,
} from "~/lib/events";
import { resolveAppearanceMode } from "~/lib/initial-appearance";
import { selectionAction, selectionCurrent, selectionStatus } from "~/lib/ipc";
import {
  isMacosPlatform,
  selectionTranslationSupportedPlatform,
} from "~/lib/platform";
import { ipcQuery } from "~/lib/query-client";
import { useSettingsStore } from "~/store/settings";

import { listenPageSelection } from "./dom";

const statusQuery = ipcQuery(
  ["translation", "selection-status"],
  selectionStatus,
);
const supported = () => isTauri() && selectionTranslationSupportedPlatform();

export function SelectionRuntime() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { theme } = useTheme();
  const positionMode = useSettingsStore((state) => state.selectionPositionMode);
  const material = useSettingsStore((state) => state.material);
  const colorTheme = useSettingsStore((state) => state.colorTheme);
  const cjkFont = useSettingsStore((state) => state.cjkFont);
  const displaySize = useSettingsStore((state) => state.displaySize);
  const locale = useSettingsStore((state) => state.locale);
  const { data } = useQuery({ ...statusQuery, enabled: supported() });
  useEffect(() => {
    if (!supported()) return;
    void emitSelectionAppearance({
      mode: resolveAppearanceMode(theme),
      colorTheme,
      material,
      cjkFont,
      displaySize,
      locale,
    }).catch(() => {});
  }, [cjkFont, colorTheme, displaySize, locale, material, theme]);
  useEffect(() => {
    if (!supported()) return;
    void selectionAction({
      kind: "labels",
      open: t`打开 MFTP`,
      pause: t`暂停划词翻译`,
      resume: t`恢复划词翻译`,
      quit: t`退出 MFTP`,
    }).catch((e) => toast.error(describeError(e, t)));
  }, [t]);
  const reportPositionError = useEffectEvent((error: unknown) => {
    toast.error(describeError(error, t));
  });

  useEffect(() => {
    if (!supported()) return;
    void selectionAction({ kind: "positionMode", mode: positionMode }).catch(
      reportPositionError,
    );
  }, [positionMode]);
  useEffect(() => {
    if (!supported()) return;
    const subscriptions = [
      createSubscription(() =>
        listenTranslationEvent(
          SELECTION_STATUS,
          () =>
            void client.invalidateQueries({ queryKey: statusQuery.queryKey }),
        ),
      ),
      createSubscription(() =>
        listenTranslationEvent(
          SELECTION_MODEL,
          () =>
            void navigate({
              to: "/tools/translation",
              search: { models: true },
            }),
        ),
      ),
      createSubscription(() =>
        listenTranslationEvent(
          SELECTION_TOOL,
          () => void navigate({ to: "/tools/translation", search: {} }),
        ),
      ),
    ];
    return () => {
      disposeSubscriptions(subscriptions);
    };
  }, [client, navigate]);
  useEffect(() => {
    if (!data?.enabled || !data.trusted || data.paused) return;

    return listenPageSelection((text) => {
      void selectionAction({ kind: "offer", text }).catch((error) =>
        toast.error(describeError(error, t)),
      );
    });
  }, [data?.enabled, data?.trusted, data?.paused, t]);
  return null;
}

export function SelectionSetting() {
  const { t } = useLingui();
  const [pending, setPending] = useState(false);
  const query = useQuery({
    ...statusQuery,
    enabled: supported(),
    refetchOnWindowFocus: "always",
    refetchInterval: 2000,
  });
  if (!supported()) return null;

  async function configure(enabled: boolean) {
    setPending(true);
    try {
      await selectionAction({ kind: "enable", enabled });
      const { data } = await query.refetch({ throwOnError: true });
      if (enabled && data && !data.trusted && isMacosPlatform()) {
        await selectionAction({ kind: "openAccessibility" });
        if (data.permissionApp) {
          toast(t`需要辅助功能权限`, {
            action: {
              label: t`在访达中显示当前应用`,
              onClick: () =>
                void selectionAction({ kind: "revealApplication" }).catch(
                  (error) => toast.error(describeError(error, t)),
                ),
            },
          });
        }
      }
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setPending(false);
    }
  }

  async function resetPermission() {
    setPending(true);
    try {
      await selectionAction({ kind: "resetPermission" });
      await query.refetch({ throwOnError: true });
      toast.success(t`辅助功能权限已重置，请重新开启划词翻译并授权`);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsControl
      id="selection-enabled"
      icon={MousePointer2}
      title={t`划词翻译`}
      description={query.error ? describeError(query.error, t) : undefined}
      compact
      error={!!query.error}
    >
      <div className="flex shrink-0 items-center gap-2">
        {isMacosPlatform() && query.data?.permissionApp ? (
          <Button
            variant="soft"
            size="sm"
            disabled={pending || !query.data}
            onClick={() => void resetPermission()}
          >
            {t`重置权限`}
          </Button>
        ) : null}
        <Switch
          id="selection-enabled"
          aria-describedby={
            query.error ? "selection-enabled-description" : undefined
          }
          checked={
            !!(query.data?.enabled && query.data.trusted && !query.data.paused)
          }
          disabled={pending || !query.data}
          onCheckedChange={(enabled) => void configure(enabled)}
        />
      </div>
    </SettingsControl>
  );
}

export function SelectionPositionSetting() {
  const { t } = useLingui();
  const mode = useSettingsStore((state) => state.selectionPositionMode);
  const setMode = useSettingsStore((state) => state.setSelectionPositionMode);
  if (!supported()) return null;
  const options = [
    {
      value: "follow",
      label: t({
        message: "跟随选区",
        comment:
          "macOS translation panel position mode, anchored to each new text selection.",
      }),
    },
    {
      value: "fixed",
      label: t({
        message: "固定位置",
        comment:
          "macOS translation panel position mode, using the last dragged position.",
      }),
    },
  ];
  return (
    <SettingChoice
      id="selection-position-mode"
      icon={Pin}
      title={t({
        message: "译文浮窗位置",
        comment:
          "Setting for the expanded panel that displays the translation. The small selection icon always follows the selection.",
      })}
      value={mode}
      options={options}
      onChange={(value) => setMode(value === "fixed" ? "fixed" : "follow")}
    />
  );
}

export function useTranslationSelection(accept: (text: string) => void) {
  const usedSelection = useRef<string | null>(null);
  const applySelection = useEffectEvent(
    (selection: SelectionCandidate | null) => {
      if (!selection || usedSelection.current === selection.id) return;
      usedSelection.current = selection.id;
      accept(selection.text);
    },
  );

  useEffect(() => {
    if (!supported()) return;
    let active = true;
    let revision = 0;

    async function readSelection() {
      if (!active) return;
      const current = ++revision;
      try {
        const next = await selectionCurrent();
        if (active && revision === current) applySelection(next);
      } catch {
        // 读取失败时保留用户在翻译页已经输入的内容。
      }
    }

    const ready = listenTranslationEvent(SELECTION_CHANGED, () => {
      void readSelection();
    });
    void ready.then(() => readSelection()).catch(() => {});
    return () => {
      active = false;
      void ready.then((dispose) => dispose()).catch(() => {});
    };
  }, []);
}
