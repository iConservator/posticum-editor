import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { repositories, type Repo } from "../github";

/** Вибір вікі: лише репозиторії, до яких користувач дав доступ застосунку Posticum на GitHub. */
export function Repos({ installUrl, onPick }: { installUrl: string; onPick: (r: Repo) => void }) {
  const [list, setList] = useState<Repo[] | null>(null);
  const [error, setError] = useState("");

  const load = () => {
    setError("");
    setList(null);
    repositories().then(setList, (e) => setError(String(e)));
  };
  useEffect(load, []);

  return (
    <main className="mx-auto w-full max-w-xl p-8">
      <h1 className="text-2xl font-semibold">Оберіть вікі</h1>
      <p className="mt-2 text-sm text-mute">
        Немає потрібного репозиторію? Підключіть його до застосунку на GitHub і оновіть список.
      </p>
      <div className="mt-4 flex gap-2">
        <button type="button" className="btn" onClick={() => openUrl(installUrl)}>Підключити репозиторій</button>
        <button type="button" className="btn" onClick={load}>Оновити</button>
      </div>
      {error && <p className="mt-6 text-sm text-mark">{error}</p>}
      {!list && !error && <p className="mt-6 text-sm text-mute">Завантажую…</p>}
      {list && list.length === 0 && <p className="mt-6 text-sm text-mute">Поки немає підключених репозиторіїв.</p>}
      <ul className="mt-6 space-y-2">
        {list?.map((r) => (
          <li key={r.full_name}>
            <button type="button" className="w-full rounded-lg border border-line px-4 py-3 text-left hover:border-mark" onClick={() => onPick(r)}>
              <span className="font-medium">{r.full_name}</span>
              <span className="ml-2 text-sm text-mute">{r.private ? "приватний" : "публічний"} · {r.default_branch}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
