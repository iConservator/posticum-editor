import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useState } from "react";

/** Перевірка оновлень із GitHub Releases під час запуску. Без мережі чи ключа мовчки нічого не показує. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [progress, setProgress] = useState<string>("");

  useEffect(() => {
    check().then(setUpdate, () => {});
  }, []);

  if (!update) return null;

  async function install() {
    if (!update) return;
    let total = 0;
    let done = 0;
    await update.downloadAndInstall((e) => {
      if (e.event === "Started") total = e.data.contentLength ?? 0;
      if (e.event === "Progress") {
        done += e.data.chunkLength;
        setProgress(total ? `${Math.round((done / total) * 100)}%` : "…");
      }
      if (e.event === "Finished") setProgress("перезапуск…");
    });
    await relaunch();
  }

  return (
    <div className="flex items-center gap-3 bg-fill px-4 py-2 text-sm">
      <span>Доступна версія {update.version}</span>
      <button type="button" className="btn ml-auto" disabled={!!progress} onClick={install}>
        {progress || "Оновити"}
      </button>
    </div>
  );
}
