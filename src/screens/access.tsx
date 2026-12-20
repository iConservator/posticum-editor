import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import type { Account } from "../App";
import {
  cancelInvitation,
  collaborators,
  findUser,
  installationFor,
  invitations,
  removeCollaborator,
  setCollaborator,
  updateInvitation,
  type Collaborator,
  type Installation,
  type Invitation,
  type Permission,
  type Repo,
} from "../github";
import { ago, Avatar, Icon, Skeleton } from "../ui";

/** Ролі Posticum поверх ролей GitHub: назва, що вона дозволяє, і дозвіл GitHub, який її дає. */
const ROLES = [
  { id: "admin", name: "Власник", gh: "admin", text: "Усе, а також керування доступом і налаштуваннями репозиторію" },
  { id: "editor", name: "Редактор", gh: "maintain", text: "Пише й публікує будь-що, керує запитами; доступом не керує" },
  { id: "author", name: "Автор", gh: "push", text: "Пише й публікує дописи, змінює фото та описи" },
  { id: "reader", name: "Читач", gh: "pull", text: "Бачить приватну вікі й чернетки, нічого не змінює" },
] as const satisfies readonly { id: string; name: string; gh: Permission; text: string }[];

type Role = (typeof ROLES)[number];

const GH: Record<string, Permission> = { admin: "admin", maintain: "maintain", write: "push", push: "push", triage: "pull", read: "pull", pull: "pull" };

/** Роль за назвою ролі GitHub (role_name учасника або permissions запрошення). */
const roleOf = (gh: string): Role => ROLES.find((r) => r.gh === GH[gh]) ?? ROLES[3];

/** Доступ до вікі: учасники, запрошення й ролі. Зміни йдуть прямо в GitHub. */
export function Access({ repo, account }: { repo: Repo; account: Account }) {
  const [people, setPeople] = useState<Collaborator[] | null>(null);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [install, setInstall] = useState<Installation | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [login, setLogin] = useState("");
  const [role, setRole] = useState<Permission>("push");

  const owner = !!repo.permissions?.admin;
  const org = repo.owner.type === "Organization";
  const mine: Role = owner ? ROLES[0] : repo.permissions?.maintain ? ROLES[1] : repo.permissions?.push ? ROLES[2] : ROLES[3];

  const load = useCallback(async () => {
    setError("");
    try {
      const [list, inv, inst] = await Promise.all([
        collaborators(repo),
        owner ? invitations(repo).catch(() => [] as Invitation[]) : Promise.resolve([] as Invitation[]),
        installationFor(repo).catch(() => null),
      ]);
      setPeople(list);
      setInvites(inv);
      setInstall(inst);
    } catch (e) {
      setError(String(e));
    }
  }, [repo, owner]);

  useEffect(() => {
    load();
  }, [load]);

  // Без дозволу «Administration» GitHub відмовить у будь-якій зміні, тож кнопки вимикаємо заздалегідь.
  const noPermission = owner && install !== undefined && install?.permissions.administration !== "write";
  const canEdit = owner && install !== undefined && !noPermission;

  /** Виконує зміну, показує підсумок і оновлює список. */
  const run = async (key: string, action: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setNote(null);
    try {
      await action();
      setNote({ text: done });
      await load();
      return true;
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setNote({
        bad: true,
        text: /not accessible by integration/i.test(text)
          ? "GitHub не дозволяє програмі змінювати доступ. Якщо ви щойно підтвердили дозвіл «Administration», вийдіть із профілю й увійдіть знову."
          : text,
      });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = login.trim().replace(/^@/, "");
    if (!name) return;
    if (people?.some((p) => p.login.toLowerCase() === name.toLowerCase())) {
      setNote({ bad: true, text: `${name} уже має доступ до цієї вікі.` });
      return;
    }
    const ok = await run(
      "invite",
      async () => {
        // Для неіснуючого логіна GitHub відповідає застосунку незрозумілою 403, тож перевіряємо заздалегідь.
        if (!(await findUser(name))) throw new Error(`Користувача «${name}» на GitHub немає. Перевірте логін.`);
        return setCollaborator(repo, name, org ? role : "push");
      },
      `Запрошення для ${name} надіслано. Доступ з'явиться, щойно людина його прийме.`,
    );
    if (ok) setLogin("");
  };

  const changeRole = (p: Collaborator, gh: Permission) =>
    run(p.login, () => setCollaborator(repo, p.login, gh), `${p.login} тепер: ${roleOf(gh).name}.`);

  const remove = (p: Collaborator) => {
    if (!confirm(`Забрати в ${p.login} доступ до ${repo.full_name}?`)) return;
    run(p.login, () => removeCollaborator(repo, p.login), `${p.login} більше не має доступу.`);
  };

  const ownerLogin = repo.owner.login.toLowerCase();
  const roleSelect = (value: Permission, disabled: boolean, onChange: (p: Permission) => void) => (
    <select className="input w-36" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Permission)}>
      {ROLES.map((x) => (
        <option key={x.id} value={x.gh}>{x.name}</option>
      ))}
    </select>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 pt-8 pb-16">
        <h1 className="text-2xl font-semibold tracking-tight">Доступ</h1>
        <p className="mt-1 max-w-2xl text-sm text-mute">
          Хто може читати й змінювати цю вікі. Програма керує учасниками репозиторію на GitHub: запрошення приходить людині на пошту й у GitHub.
        </p>

        <section className="card mt-6 flex items-center gap-4 p-5 rise">
          <Avatar user={account.user ?? { login: account.login, avatar_url: "" }} size={44} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Ви: {mine.name}</p>
            <p className="text-sm text-mute">{mine.text}</p>
          </div>
          <button type="button" className="btn" onClick={() => openUrl(`${repo.html_url}/settings/access`)} disabled={!owner}>
            На GitHub <Icon name="external" className="icon-sm" />
          </button>
        </section>

        {noPermission && (
          <section className="note mt-4 text-sm fade-in">
            <p className="font-medium">Щоб керувати доступом звідси, програмі потрібен дозвіл «Administration».</p>
            <p className="mt-1 text-mute">
              Його додають у налаштуваннях застосунку Posticum на GitHub (Repository permissions → Administration → Read and write), а власник
              репозиторію підтверджує новий дозвіл на сторінці встановлення. Доти учасників можна лише переглядати.
            </p>
            {install && (
              <button type="button" className="btn mt-3" onClick={() => openUrl(install.html_url)}>
                Сторінка встановлення <Icon name="external" className="icon-sm" />
              </button>
            )}
          </section>
        )}

        <section className="mt-8 rise" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold">Учасники</h2>
            {people && <span className="text-sm text-mute">{people.length}</span>}
            {owner && (
              <form className="ml-auto flex gap-2" onSubmit={invite}>
                <input
                  className="input w-52"
                  placeholder="Логін на GitHub"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  disabled={!canEdit || busy !== null}
                  spellCheck={false}
                  autoCapitalize="off"
                />
                {org && roleSelect(role, !canEdit || busy !== null, setRole)}
                <button type="submit" className="btn btn-primary" disabled={!canEdit || busy !== null || !login.trim()}>
                  {busy === "invite" ? <span className="spin" aria-hidden /> : <Icon name="plus" />} Запросити
                </button>
              </form>
            )}
          </div>

          {owner && !org && (
            <p className="mt-2 text-sm text-mute">
              Це особистий репозиторій: GitHub дає всім запрошеним однакові права автора. Окремі ролі є лише в репозиторіях організацій.
            </p>
          )}
          {note && <p className={`note mt-4 text-sm fade-in ${note.bad ? "note-bad" : "note-ok"}`}>{note.text}</p>}

          {error ? (
            <p className="note mt-4 text-sm">
              {owner ? error : "Список учасників бачать лише ті, хто має право запису в репозиторій."}
            </p>
          ) : (
            <ul className="card mt-4 divide-y divide-line">
              {!people &&
                Array.from({ length: 3 }, (_, i) => (
                  <li key={i} className="flex items-center gap-3 px-4 py-3" aria-hidden>
                    <Skeleton className="size-8 rounded-full" />
                    <Skeleton className="block h-4 w-32" />
                    <Skeleton className="ml-auto block h-8 w-32 rounded-lg" />
                  </li>
                ))}
              {people?.map((p) => {
                const isOwner = p.login.toLowerCase() === ownerLogin;
                const r = isOwner ? ROLES[0] : roleOf(p.role_name);
                const locked = !canEdit || isOwner || p.login === account.login || busy !== null;
                return (
                  <li key={p.login} className="flex items-center gap-3 px-4 py-3 fade-in">
                    <Avatar user={p} size={32} />
                    <button type="button" className="link min-w-0 truncate text-ink" onClick={() => openUrl(p.html_url)}>
                      {p.login}
                    </button>
                    {p.login === account.login && <span className="chip">Ви</span>}
                    {busy === p.login && <span className="spin" aria-hidden />}
                    <span className="ml-auto" />
                    {org && !isOwner ? roleSelect(r.gh, locked, (gh) => changeRole(p, gh)) : <span className="chip">{r.name}</span>}
                    {owner && (
                      <button
                        type="button"
                        className="icon-button"
                        title={isOwner ? "Власника не можна прибрати" : `Забрати доступ у ${p.login}`}
                        aria-label={`Забрати доступ у ${p.login}`}
                        disabled={locked}
                        onClick={() => remove(p)}
                      >
                        <Icon name="close" />
                      </button>
                    )}
                  </li>
                );
              })}
              {invites.map((inv) => {
                const who = inv.invitee?.login ?? "запрошення";
                const key = `inv-${inv.id}`;
                const r = roleOf(inv.permissions);
                return (
                  <li key={key} className="flex items-center gap-3 px-4 py-3 fade-in">
                    {inv.invitee ? <Avatar user={inv.invitee} size={32} /> : <span className="size-8 rounded-full bg-fill" />}
                    <span className="min-w-0 truncate text-mute">{who}</span>
                    <span className="chip">Запрошено {ago(inv.created_at)}</span>
                    {busy === key && <span className="spin" aria-hidden />}
                    <span className="ml-auto" />
                    {org
                      ? roleSelect(r.gh, !canEdit || busy !== null, (gh) =>
                          run(key, () => updateInvitation(repo, inv.id, gh), `Роль у запрошенні для ${who} змінено.`),
                        )
                      : <span className="chip">{r.name}</span>}
                    <button
                      type="button"
                      className="icon-button"
                      title="Скасувати запрошення"
                      aria-label={`Скасувати запрошення для ${who}`}
                      disabled={!canEdit || busy !== null}
                      onClick={() => run(key, () => cancelInvitation(repo, inv.id), `Запрошення для ${who} скасовано.`)}
                    >
                      <Icon name="close" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mt-8 rise" style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className="font-semibold">Ролі</h2>
          <ul className="mt-4 grid grid-cols-2 gap-3">
            {ROLES.map((r) => (
              <li key={r.id} className="card p-4" data-mine={r.id === mine.id || undefined}>
                <p className="flex items-center gap-2 font-medium">
                  {r.name}
                  {r.id === mine.id && <span className="chip">Ваша</span>}
                </p>
                <p className="mt-1 text-sm text-mute">{r.text}</p>
                <p className="mt-2 text-xs text-mute">GitHub: {r.gh}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-8 rise" style={{ "--i": 3 } as React.CSSProperties}>
          <div className="flex items-center gap-3">
            <h2 className="font-semibold">Правила публікації</h2>
            <span className="chip chip-mark">Незабаром</span>
          </div>
          <div className="card mt-4 divide-y divide-line">
            {[
              ["Публікація лише через перевірку", "Автори надсилають зміни запитом на злиття, власник або редактор підтверджує"],
              ["Розділи для авторів", "Кожному автору можна відкрити лише потрібні розділи"],
              ["Захист налаштувань сайту", "site.config.ts і логотип змінює тільки власник"],
            ].map(([title, text]) => (
              <label key={title} className="flex items-center gap-4 px-4 py-3 opacity-60">
                <span className="flex-1">
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-mute">{text}</span>
                </span>
                <input type="checkbox" className="switch" disabled />
              </label>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
