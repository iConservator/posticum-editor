import { useEffect, useRef, useState } from "react";
import { newPage, newPost, newSection, nextNumber, ROOT, slugify, slugOk, type Section } from "../content";
import { Icon } from "../ui";

export type Kind = "post" | "page" | "section";
/** Що створюємо і де саме: місце підставляється з кнопки, яку натиснули. */
export type Create = { kind: Kind; section?: string; page?: string };

const NAMES: Record<Kind, { tab: string; title: string; hint: string }> = {
  post: { tab: "Допис", title: "Новий допис", hint: "Розділ історії на сторінці. Порядок задає номер на початку імені файлу." },
  page: { tab: "Сторінка", title: "Нова сторінка", hint: "Картка в розділі з власною адресою, описом, фото й дописами." },
  section: { tab: "Розділ", title: "Новий розділ", hint: "Вкладка на головній сайту. У ній лежать сторінки." },
};

/** Вікно створення. Файл лише додається до змін: на GitHub він потрапить під час публікації. */
export function CreateDialog({
  start,
  list,
  onClose,
  onCreate,
}: {
  start: Create;
  list: Section[];
  onClose: () => void;
  onCreate: (path: string, text: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<Kind>(start.kind);
  const [section, setSection] = useState(start.section ?? list[0]?.slug ?? "");
  const pages = list.find((s) => s.slug === section)?.products ?? [];
  const [pageSlug, setPage] = useState(start.page ?? "");
  const page = pages.find((p) => p.slug === pageSlug) ?? pages[0];
  const [title, setTitle] = useState("");
  const [own, setOwn] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  const [order, setOrder] = useState(String(list.length + 1));
  const [draft, setDraft] = useState(false);

  useEffect(() => void (dialog.current?.open || dialog.current?.showModal()), []);

  // Адреса пишеться сама з назви, доки її не змінили вручну.
  const slug = own ?? slugify(title);
  const id = kind === "post" && page ? `${nextNumber(page)}-${slug}` : slug;
  const dir = kind === "section" ? ROOT : kind === "page" ? `${ROOT}/${section}` : `${page?.dir ?? ""}`;
  const path = kind === "section" ? `${dir}/${slug}/repo.md` : kind === "page" ? `${dir}/${slug}/product.md` : `${dir}/${id}.md`;

  const missing = kind === "page" && !section ? "Спершу створіть розділ." : kind === "post" && !page ? "У цьому розділі ще немає сторінок. Спершу створіть сторінку." : "";
  const taken = kind === "section" ? list.some((s) => s.slug === slug) : kind === "page" ? pages.some((p) => p.slug === slug) : false;
  const problem = !slug
    ? own !== null || title.trim()
      ? "Впишіть адресу латиницею."
      : ""
    : !slugOk(slug)
      ? "Лише малі латинські літери, цифри й дефіс між ними."
      : taken
        ? "Така адреса вже є."
        : kind === "section" && slug === "media"
          ? "Адреса «media» зайнята: там лежать фото сайту."
          : "";
  const ready = !missing && !problem && !!slug && !!title.trim();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const name = title.trim();
    onCreate(path, kind === "section" ? newSection(name, Number(order) || list.length + 1) : kind === "page" ? newPage(name, summary.trim(), draft) : newPost(name, draft));
  };

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="create-title"
      onClose={onClose}
      onPointerDown={(e) => e.target === e.currentTarget && dialog.current?.close()}
    >
      <form onSubmit={submit} className="p-6">
        <div className="flex items-center gap-3">
          <h2 id="create-title" className="flex-1 text-xl font-semibold tracking-tight">{NAMES[kind].title}</h2>
          <button type="button" className="icon-button" aria-label="Закрити" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <div className="segments mt-4" role="group" aria-label="Що створити">
          {(Object.keys(NAMES) as Kind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{NAMES[k].tab}</button>
          ))}
        </div>
        <p className="mt-3 text-sm text-mute">{NAMES[kind].hint}</p>

        {kind !== "section" && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="field">
              <span>Розділ</span>
              <select className="input" value={section} disabled={!list.length} onChange={(e) => setSection(e.target.value)}>
                {list.map((s) => <option key={s.slug}>{s.slug}</option>)}
              </select>
            </label>
            {kind === "post" && (
              <label className="field">
                <span>Сторінка</span>
                <select className="input" value={page?.slug ?? ""} disabled={!page} onChange={(e) => setPage(e.target.value)}>
                  {pages.map((p) => <option key={p.slug}>{p.slug}</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        {missing ? (
          <div className="note mt-4 text-sm">
            {missing}
            <button type="button" className="link mt-1 block underline underline-offset-4" onClick={() => setKind(kind === "post" && section ? "page" : "section")}>
              {kind === "post" && section ? "Створити сторінку" : "Створити розділ"}
            </button>
          </div>
        ) : (
          <>
            <label className="field mt-4">
              <span>Назва</span>
              <input className="input" value={title} autoFocus onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field mt-4">
              <span>Адреса</span>
              <input
                className="input font-mono"
                value={slug}
                spellCheck={false}
                aria-invalid={!!problem}
                aria-describedby="create-path"
                onChange={(e) => setOwn(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
              />
            </label>
            <p id="create-path" className={`mt-1.5 text-xs break-all ${problem ? "text-mark" : "text-mute"}`}>
              {problem || (slug ? path : "Складеться з назви. Після публікації її краще не змінювати.")}
            </p>
            {kind === "page" && (
              <label className="field mt-4">
                <span>Короткий опис для картки</span>
                <input className="input" value={summary} onChange={(e) => setSummary(e.target.value)} />
              </label>
            )}
            {kind === "section" ? (
              <label className="field mt-4 w-40">
                <span>Місце серед вкладок</span>
                <input className="input" type="number" min={1} value={order} onChange={(e) => setOrder(e.target.value)} />
              </label>
            ) : (
              <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-sm">
                <input type="checkbox" className="check" checked={draft} onChange={(e) => setDraft(e.target.checked)} />
                Чернетка: у репозиторії є, на сайті не видно
              </label>
            )}
          </>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Скасувати</button>
          <button type="submit" className="btn btn-primary" disabled={!ready}>
            <Icon name="plus" /> Створити
          </button>
        </div>
      </form>
    </dialog>
  );
}
