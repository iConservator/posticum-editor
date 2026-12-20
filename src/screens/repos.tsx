import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import type { Account } from "../App";
import { repositories, type Repo } from "../github";
import { ago, Avatar, Brand, Icon, ProfileMenu, Skeleton, useVersion } from "../ui";

/** Головна: вікі, до яких користувач дав доступ застосунку Posticum на GitHub. */
export function Repos({ account, onPick }: { account: Account; onPick: (r: Repo) => void }) {
  const [list, setList] = useState<Repo[] | null>(null);
  const [error, setError] = useState("");
  const version = useVersion();

  const load = () => {
    setError("");
    setList(null);
    repositories().then(setList, (e) => setError(String(e)));
  };
  useEffect(load, []);

  const name = account.user?.name?.split(" ")[0] ?? account.login;

  return (
    <div className="flex h-full flex-col">
      <header className="topbar">
        <Brand />
        <div className="ml-auto">
          <ProfileMenu user={account.user} login={account.login} installUrl={account.installUrl} onSignOut={account.signOut} />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-8 pt-12 pb-16">
          <p className="text-sm text-mute rise">Вітаю, {name}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight rise" style={{ "--i": 1 } as React.CSSProperties}>Ваші вікі</h1>
          <p className="mt-2 max-w-2xl text-mute rise" style={{ "--i": 2 } as React.CSSProperties}>
            Тут лише репозиторії, до яких ви дали доступ застосунку Posticum. Немає потрібного? Підключіть його карткою нижче, а потім оновіть список.
          </p>

          {error && (
            <div className="note note-bad mt-8">
              {error}
              <button type="button" className="link ml-3" onClick={load}>Спробувати ще раз</button>
            </div>
          )}

          <ul className="repo-grid mt-8">
            {!list && !error && Array.from({ length: 4 }, (_, i) => <RepoSkeleton key={i} />)}
            {list?.map((r, i) => (
              <li key={r.full_name} className="rise" style={{ "--i": i } as React.CSSProperties}>
                <RepoCard repo={r} onPick={() => onPick(r)} />
              </li>
            ))}
            {list && (
              <li className="rise" style={{ "--i": list.length } as React.CSSProperties}>
                <button type="button" className="repo-card repo-add" onClick={() => openUrl(account.installUrl)}>
                  <span className="repo-add-plus"><Icon name="plus" /></span>
                  <span className="font-medium">{list.length ? "Підключити ще одну вікі" : "Підключіть першу вікі"}</span>
                  <span className="text-sm text-mute">Створіть репозиторій із шаблону posticum-template і дайте програмі доступ до нього</span>
                </button>
              </li>
            )}
          </ul>
          {list && (
            <p className="mt-8 text-center rise" style={{ "--i": list.length + 1 } as React.CSSProperties}>
              <button type="button" className="link underline decoration-line underline-offset-4 hover:decoration-mark" onClick={load}>
                Оновити список
              </button>
            </p>
          )}
        </div>
      </main>

      <footer className="flex items-center gap-3 border-t border-line px-8 py-3 text-xs text-mute">
        <span>Posticum Editor {version && `v${version}`}</span>
        <button type="button" className="link ml-auto" onClick={() => openUrl("https://github.com/iConservator/posticum-editor/releases")}>
          Що нового
        </button>
      </footer>
    </div>
  );
}

function RepoCard({ repo: r, onPick }: { repo: Repo; onPick: () => void }) {
  const role = r.permissions?.admin ? "Власник" : r.permissions?.push ? "Редактор" : "Читач";
  return (
    <button type="button" className="repo-card" onClick={onPick}>
      <span className="flex items-center gap-3">
        <Avatar user={r.owner} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-mute">{r.owner.login}</span>
          <span className="block truncate text-lg leading-tight font-semibold">{r.name}</span>
        </span>
        <Icon name="chevron" className="icon repo-go" />
      </span>
      <span className="line-clamp-2 min-h-10 text-sm text-mute">{r.description || "Без опису"}</span>
      <span className="mt-auto flex flex-wrap items-center gap-2 text-xs text-mute">
        <span className="chip">
          <Icon name={r.private ? "lock" : "globe"} className="icon-xs" />
          {r.private ? "Приватний" : "Публічний"}
        </span>
        <span className="chip">{role}</span>
        {r.pushed_at && <span className="ml-auto">Оновлено {ago(r.pushed_at)}</span>}
      </span>
    </button>
  );
}

function RepoSkeleton() {
  return (
    <li className="repo-card" aria-hidden>
      <span className="flex items-center gap-3">
        <Skeleton className="size-9 rounded-full" />
        <span className="flex-1 space-y-2">
          <Skeleton className="block h-3 w-20" />
          <Skeleton className="block h-5 w-40" />
        </span>
      </span>
      <Skeleton className="block h-3 w-full" />
      <Skeleton className="block h-3 w-2/3" />
      <span className="mt-auto flex gap-2">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </span>
    </li>
  );
}
