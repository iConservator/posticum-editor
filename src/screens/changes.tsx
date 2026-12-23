import { useMemo } from "react";
import { isConflict, isNew, parentsOf, problemOf, type Doc } from "../drafts";
import { inTitle, useBinds } from "../hotkeys";
import type { TreeItem } from "../github";
import { Icon } from "../ui";

export const short = (path: string) => path.replace(/^content\//, "");

/** Типове повідомлення коміту: «[+]» для самих нових файлів, «[~]» для решти. */
export function autoMessage(files: Doc[]) {
  const mark = files.length && files.every(isNew) ? "[+]" : "[~]";
  if (files.length < 2) return `${mark} ${files.map((f) => short(f.path)).join("")}`;
  const names = files.slice(0, 3).map((f) => short(f.path));
  return `${mark} ${filesLabel(files.length)}: ${names.join(", ")}${files.length > 3 ? "…" : ""}`;
}

export const filesLabel = (n: number) => {
  const f = new Intl.PluralRules("uk").select(n);
  return `${n} ${f === "one" ? "файл" : f === "few" ? "файли" : "файлів"}`;
};

/** Вибрані файли разом з описами нових розділів і сторінок, без яких вони не з'являться на сайті. */
export function selection(changes: Doc[], skip: Set<string>) {
  const picked = changes.filter((c) => !skip.has(c.path));
  const forced = new Set(picked.flatMap((c) => parentsOf(c.path, changes)));
  return { files: changes.filter((c) => !skip.has(c.path) || forced.has(c.path)), forced };
}

/** Усі неопубліковані файли: що піде в коміт, з яким повідомленням, що заважає. */
export function Changes({
  changes,
  items,
  skip,
  message,
  busy,
  canPush,
  note,
  onSkip,
  onMessage,
  onOpen,
  onDiscard,
  onKeepMine,
  onPublish,
}: {
  changes: Doc[];
  items: TreeItem[];
  skip: Set<string>;
  message: string;
  busy: boolean;
  canPush: boolean;
  note: { text: string; bad?: boolean } | null;
  onSkip: (skip: Set<string>) => void;
  onMessage: (m: string) => void;
  onOpen: (path: string) => void;
  onDiscard: (doc: Doc) => void;
  onKeepMine: (path: string) => void;
  onPublish: () => void;
}) {
  const binds = useBinds();
  const { files, forced } = useMemo(() => selection(changes, skip), [changes, skip]);
  const problems = useMemo(() => new Map(changes.map((c) => [c.path, problemOf(c, items)])), [changes, items]);
  const picked = new Set(files.map((f) => f.path));
  const conflicts = files.filter((f) => isConflict(f, items)).length;
  const broken = files.filter((f) => problems.get(f.path)).length;

  const toggle = (path: string) => {
    const next = new Set(skip);
    if (!next.delete(path)) next.add(path);
    onSkip(next);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 pt-8 pb-16">
        <h1 className="text-2xl font-semibold tracking-tight">Зміни</h1>
        <p className="mt-1 text-sm text-mute">
          Вибрані файли підуть на GitHub одним комітом, і сайт збереться один раз. Неопубліковане зберігається на цьому комп'ютері.
        </p>
        {note && <p className={`note mt-5 ${note.bad ? "note-bad" : "note-ok"}`} role="status">{note.text}</p>}

        {changes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-mute">
            <Icon name="check" className="icon-lg" />
            <p className="font-medium text-ink">Усе опубліковано</p>
            <p className="text-sm">Відкрийте файл ліворуч і змініть його: він з'явиться тут.</p>
          </div>
        ) : (
          <>
            <div className="card mt-6 overflow-hidden">
              <label className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-2.5 text-sm text-mute">
                <input
                  type="checkbox"
                  className="check"
                  checked={files.length === changes.length}
                  ref={(el) => void (el && (el.indeterminate = files.length > 0 && files.length < changes.length))}
                  onChange={() => onSkip(files.length === changes.length ? new Set(changes.map((c) => c.path)) : new Set())}
                />
                Вибрано {files.length} з {changes.length}
              </label>
              <ul className="divide-y divide-line">
                {changes.map((c) => {
                  const conflict = isConflict(c, items);
                  const problem = problems.get(c.path);
                  return (
                    <li key={c.path} className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          className="check"
                          aria-label={`Опублікувати ${short(c.path)}`}
                          checked={picked.has(c.path)}
                          disabled={forced.has(c.path)}
                          title={forced.has(c.path) ? "Потрібен для вибраних файлів усередині" : undefined}
                          onChange={() => toggle(c.path)}
                        />
                        <button type="button" className="link min-w-0 flex-1 truncate text-left text-sm text-ink" title={`Відкрити ${c.path}`} onClick={() => onOpen(c.path)}>
                          {short(c.path)}
                        </button>
                        <span className={`chip ${isNew(c) ? "chip-mark" : ""}`}>{isNew(c) ? "Новий" : "Змінено"}</span>
                        <button type="button" className="icon-button" disabled={busy} title={isNew(c) ? "Прибрати новий файл" : "Скасувати правки"} aria-label={`Скасувати зміни в ${short(c.path)}`} onClick={() => onDiscard(c)}>
                          <Icon name="close" className="icon-sm" />
                        </button>
                      </div>
                      {conflict && (
                        <div className="mt-1.5 ml-7 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                          <span className="text-mark">На GitHub цей файл тим часом змінили.</span>
                          <button type="button" className="link underline underline-offset-4" onClick={() => onKeepMine(c.path)}>Залишити мою версію</button>
                          <button type="button" className="link underline underline-offset-4" onClick={() => onDiscard(c)}>Взяти з GitHub</button>
                        </div>
                      )}
                      {problem && <p className="mt-1 ml-7 text-sm text-mark">Сайт не збереться: {problem}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>

            <form
              className="mt-6"
              onSubmit={(e) => {
                e.preventDefault();
                onPublish();
              }}
            >
              <label className="field">
                <span>Повідомлення коміту</span>
                <input className="input" value={message} placeholder={autoMessage(files)} onChange={(e) => onMessage(e.target.value)} />
              </label>
              <div className="mt-4 flex items-center gap-4">
                <button type="submit" className="btn btn-primary" disabled={busy || !canPush || !files.length || conflicts > 0} title={`Опублікувати вибране${inTitle(binds.publish)}`}>
                  {busy ? <span className="spin" aria-hidden /> : <Icon name="upload" />} {busy ? "Публікую…" : `Опублікувати ${filesLabel(files.length)}`}
                </button>
                <p className="text-sm text-mute">
                  {!canPush
                    ? "У вас немає права запису в цей репозиторій."
                    : conflicts
                      ? "Спершу виберіть версію для файлів, які змінили на GitHub."
                      : broken
                        ? "Є файли з помилками: з ними сайт не оновиться."
                        : ""}
                </p>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
