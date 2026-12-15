import { useLingui } from "@lingui/react/macro";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { toIpcError } from "~/lib/errors";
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
    [picking, setPicking] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const mounted = useRef(false),
    working = useRef(false),
    pickGeneration = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function changeTab(next: string) {
    if (working.current || next === tab) return;
    // 标签切换保留数据选择，只清除无需跨表单保留的明文密码。
    pickGeneration.current++;
    setPicking(false);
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
    setPicking(false);
    setFile(null);
    setImportPassword("");
    setReport(null);
    setError(null);
  }

  const passwordInvalid =
    encrypted && (!password || password !== confirmPassword);

  async function exportBackup() {
    if (working.current || !selected.size || passwordInvalid) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      const sections = available
        .map((s) => s.id)
        .filter((id) => selected.has(id));
      const raw = await dataExport(sections, encrypted ? password : null);
      if (!mounted.current) return;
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
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function pick() {
    if (working.current) return;
    const generation = ++pickGeneration.current;
    const alive = () =>
      mounted.current && pickGeneration.current === generation;
    setPicking(true);
    setError(null);
    try {
      const path = await pickFilePathNative({
        title: t`选择备份文件`,
        filterName: "JSON",
        extensions: ["json"],
        allowMobile: true,
      });
      if (!path || !alive()) return;
      const raw = await readTextFile(path);
      if (!alive()) return;
      const preview = await dataInspect(raw);
      if (alive()) {
        setFile({ name: baseName(path), raw, preview });
        setImportPassword("");
        setReport(null);
      }
    } catch (cause) {
      if (alive()) setError(toIpcError(cause).payload);
    } finally {
      if (alive()) setPicking(false);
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
    setError(null);
    try {
      const next = await dataImport(
        file.raw,
        file.preview.encrypted ? importPassword : null,
        mode,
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
      working.current = false;
      if (mounted.current) setBusy(false);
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
