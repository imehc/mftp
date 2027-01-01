import { useLingui } from "@lingui/react/macro";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { BackupProgress } from "~/bindings";
import { toIpcError } from "~/lib/errors";
import { listenBackupProgress } from "~/lib/events";
import { baseName, downloadBlob, pickFilePathNative } from "~/lib/files";
import { dataExport, dataImport, dataInspect } from "~/lib/ipc";
import { isDesktopPlatform } from "~/lib/platform";
import { invalidateData } from "~/lib/query-client";
import { useHostsStore } from "~/store/hosts";
import type {
  AppError,
  ExportSection,
  ImportMode,
  ImportPreview,
  ImportReport,
} from "~/types";

import { exportSections } from "./sections";

export type BackupPickStage = "picking" | "reading" | "inspecting";

interface PickedBackup {
  name: string;
  raw: string;
  preview: ImportPreview;
}

const SENSITIVE_SECTIONS: ReadonlySet<ExportSection> = new Set([
  "vault",
  "hosts",
]);

function includesSensitive(sections: ReadonlySet<ExportSection>) {
  for (const id of SENSITIVE_SECTIONS) {
    if (sections.has(id)) return true;
  }
  return false;
}

export function useBackup() {
  const { t } = useLingui();
  const available = exportSections.filter(
    (s) => s.id !== "lan" || isDesktopPlatform(),
  );
  const [tab, setTab] = useState("export");
  const [selected, setSelected] = useState<Set<ExportSection>>(
    () => new Set(available.map((s) => s.id)),
  );
  const [encrypted, setEncryptedState] = useState(() =>
    available.some((s) => SENSITIVE_SECTIONS.has(s.id)),
  );
  const encryptionTouched = useRef(false);
  const [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState("");
  const [file, setFile] = useState<PickedBackup | null>(null);
  const [importPassword, setImportPassword] = useState("");
  const [mode, setMode] = useState<ImportMode>("merge");
  const [busy, setBusy] = useState(false),
    [pickStage, setPickStage] = useState<BackupPickStage | null>(null);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const mounted = useRef(false),
    working = useRef(false),
    pickGeneration = useRef(0),
    unlistenRef = useRef<(() => void) | undefined>(undefined);
  const picking = pickStage !== null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      unlistenRef.current?.();
      unlistenRef.current = undefined;
    };
  }, []);

  function releaseListener() {
    unlistenRef.current?.();
    unlistenRef.current = undefined;
  }

  function changeTab(next: string) {
    if (working.current || next === tab) return;
    // 标签切换保留数据选择，只清除无需跨表单保留的明文密码。
    pickGeneration.current++;
    setPickStage(null);
    setTab(next);
    setPassword("");
    setConfirmPassword("");
    setImportPassword("");
    setError(null);
  }

  function setEncrypted(next: boolean) {
    encryptionTouched.current = true;
    setEncryptedState(next);
    if (!next) {
      setPassword("");
      setConfirmPassword("");
    }
  }

  function applySelection(next: Set<ExportSection>) {
    setSelected(next);
    if (!encryptionTouched.current) {
      const shouldEncrypt = includesSensitive(next);
      setEncryptedState(shouldEncrypt);
      if (!shouldEncrypt) {
        setPassword("");
        setConfirmPassword("");
      }
    }
  }

  function toggle(id: ExportSection) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    applySelection(next);
  }

  function toggleAll() {
    if (selected.size === available.length) {
      applySelection(new Set());
    } else {
      applySelection(new Set(available.map((section) => section.id)));
    }
  }

  function clearFile() {
    if (working.current) return;
    pickGeneration.current++;
    setPickStage(null);
    setFile(null);
    setImportPassword("");
    setReport(null);
    setError(null);
  }

  const passwordInvalid =
    encrypted && (!password || password !== confirmPassword);

  const sectionLabels: Partial<Record<ExportSection, string>> = {
    vault: t`密码本`,
    hosts: t`主机`,
    todo: t`待办`,
    lan: t`局域网`,
    aiTranslations: t`AI 译文`,
  };

  function formatStatusLabel(): string | null {
    if (!busy) return null;
    if (saving) return t`正在保存备份文件…`;
    if (progress) {
      const section = progress.section
        ? (sectionLabels[progress.section] ?? t`其他应用数据`)
        : "";
      const step =
        progress.completedSections != null &&
        progress.totalSections != null &&
        progress.totalSections > 0
          ? ` (${progress.completedSections}/${progress.totalSections})`
          : "";
      switch (progress.stage) {
        case "readingSection":
          return t({
            comment:
              "导出备份时正在读取某个数据模块，section 是模块名，step 是可选序号",
            message: `正在读取${section}${step}…`,
          });
        case "encrypting":
          return t`正在加密备份…`;
        case "serializing":
          return t`正在生成备份文件…`;
        case "parsing":
          return t`正在解析并校验备份…`;
        case "decrypting":
          return t`正在解密备份…`;
        case "importingSection":
          return t({
            comment:
              "导入备份时正在写入某个数据模块，section 是模块名，step 是可选序号",
            message: `正在写入${section}${step}…`,
          });
        case "committing":
          return t`正在提交数据…`;
      }
    }
    return tab === "export" ? t`正在导出…` : t`正在导入…`;
  }

  async function exportBackup() {
    if (working.current || !selected.size || passwordInvalid) return;
    working.current = true;
    setBusy(true);
    setSaving(false);
    setProgress(null);
    setError(null);
    const requestId = crypto.randomUUID();
    let active = true;
    try {
      const sections = available
        .map((s) => s.id)
        .filter((id) => selected.has(id));
      const unlisten = await listenBackupProgress(requestId, (next) => {
        if (active && mounted.current) setProgress(next);
      }).catch(() => undefined);
      unlistenRef.current = unlisten;
      const raw = await dataExport(
        sections,
        encrypted ? password : null,
        requestId,
      );
      active = false;
      releaseListener();
      if (!mounted.current) return;
      setSaving(true);
      const result = await downloadBlob(
        new Blob([raw], { type: "application/json" }),
        `mftp-export-${format(new Date(), "yyyyMMdd")}.json`,
      );
      if (mounted.current && result !== false) {
        setPassword("");
        setConfirmPassword("");
        toast.success(t`已导出`);
      }
    } catch (cause) {
      if (mounted.current) setError(toIpcError(cause).payload);
    } finally {
      active = false;
      releaseListener();
      working.current = false;
      if (mounted.current) {
        setBusy(false);
        setSaving(false);
        setProgress(null);
      }
    }
  }

  async function pick() {
    if (working.current) return;
    const generation = ++pickGeneration.current;
    const alive = () =>
      mounted.current && pickGeneration.current === generation;
    setPickStage("picking");
    setError(null);
    try {
      const path = await pickFilePathNative({
        title: t`选择备份文件`,
        filterName: "JSON",
        extensions: ["json"],
        allowMobile: true,
      });
      if (!path || !alive()) return;
      setPickStage("reading");
      const raw = await readTextFile(path);
      if (!alive()) return;
      setPickStage("inspecting");
      const preview = await dataInspect(raw);
      if (alive()) {
        setFile({ name: baseName(path), raw, preview });
        setImportPassword("");
        setReport(null);
      }
    } catch (cause) {
      if (alive()) setError(toIpcError(cause).payload);
    } finally {
      if (alive()) setPickStage(null);
    }
  }

  async function importBackup() {
    if (
      working.current ||
      picking ||
      !file ||
      (file.preview.encrypted && !importPassword)
    )
      return;
    working.current = true;
    setBusy(true);
    setProgress(null);
    setError(null);
    const requestId = crypto.randomUUID();
    let active = true;
    try {
      const unlisten = await listenBackupProgress(requestId, (next) => {
        if (active && mounted.current) setProgress(next);
      }).catch(() => undefined);
      unlistenRef.current = unlisten;
      const next = await dataImport(
        file.raw,
        file.preview.encrypted ? importPassword : null,
        mode,
        requestId,
      );
      // 写入已经成功，缓存刷新不能使用户误以为导入失败而再次执行写入。
      if (next.sections.some((entry) => entry.section === "hosts"))
        useHostsStore.getState().invalidate();
      void invalidateData([
        ...next.sections.map((entry) =>
          entry.section === "aiTranslations" ? "poetry" : entry.section,
        ),
        ...(next.sections.some((entry) => entry.section === "hosts")
          ? ["ssh-keys"]
          : []),
        "about",
      ]);
      if (mounted.current) {
        setReport(next);
        setImportPassword("");
        setConfirmOverwrite(false);
      }
    } catch (cause) {
      if (mounted.current) setError(toIpcError(cause).payload);
    } finally {
      active = false;
      releaseListener();
      working.current = false;
      if (mounted.current) {
        setBusy(false);
        setProgress(null);
      }
    }
  }

  function submitImport() {
    if (mode === "overwrite") setConfirmOverwrite(true);
    else void importBackup();
  }

  const hasSensitiveSelected = includesSensitive(selected);

  return {
    available,
    tab,
    changeTab,
    selected,
    hasSensitiveSelected,
    toggle,
    toggleAll,
    clearFile,
    encrypted,
    setEncrypted,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    passwordInvalid,
    file,
    importPassword,
    setImportPassword,
    mode,
    setMode,
    busy,
    picking,
    pickStage,
    progress,
    saving,
    statusLabel: formatStatusLabel(),
    error,
    report,
    confirmOverwrite,
    setConfirmOverwrite,
    exportBackup,
    pick,
    importBackup,
    submitImport,
  };
}

export type BackupController = ReturnType<typeof useBackup>;
