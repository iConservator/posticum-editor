import { parsePost, type Source } from "@posticum/markup";
import { Blocks, Rich } from "@posticum/markup/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { homePage, sections, type Section } from "../content";
import { readFile, tree, writeFile, type Repo } from "../github";
import { useMedia } from "../media";

type Open = { path: string; id: string; text: string; sha: string; saved: string };

/** Робоче місце: дерево розділів зліва, текст допису посередині, перегляд як на сайті справа. */
export function Workspace({ repo, login, onBack }: { repo: Repo; login: string; onBack: () => void }) {
  const [list, setList] = useState<Section[] | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const media = useMedia(repo);

  const reload = useCallback(() => {
    setStatus("");
    tree(repo).then(
      (t) => {
        setList(sections(t));
        setHome(homePage(t));
      },
      (e) => setStatus(String(e)),
    );
  }, [repo]);
  useEffect(reload, [reload]);

  async function pick(path: string, id: string) {
    if (open && open.text !== open.saved && !confirm("Є незбережені зміни. Відкрити інший файл?")) return;
    setStatus("Відкриваю…");
    try {
      const f = await readFile(repo, path);
      setOpen({ path, id, text: f.text, sha: f.sha, saved: f.text });
      setStatus("");
    } catch (e) {
      setStatus(String(e));
    }
  }

  const save = useCallback(async () => {
    if (!open || open.text === open.saved || busy) return;
    setBusy(true);
    setStatus("Публікую…");
    try {
      const sha = await writeFile(repo, open.path, open.text, `[~] ${open.path.replace(/^content\//, "")}`, open.sha);
      setOpen((o) => (o ? { ...o, sha, saved: o.text } : o));
      setStatus("Опубліковано: GitHub Actions оновить сайт за хвилину-дві");
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  }, [open, busy, repo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [save]);

  // Розбір за тими самими правилами, що й на сайті. Помилки стають видимими блоками, а не зупиняють перегляд.
  const preview = useMemo(() => {
    if (!open) return null;
    const dir = open.path.slice(0, open.path.lastIndexOf("/"));
    const from: Source = {
      name: open.path,
      strict: false,
      image: (file) => media.get(`${dir}/${file}`),
      video: (file) =>
        `https://raw.githubusercontent.com/${repo.full_name}/${encodeURIComponent(repo.default_branch)}/${dir}/${encodeURIComponent(file)}`,
    };
    try {
      return { post: parsePost(from, open.id, open.text), error: "" };
    } catch (e) {
      return { post: null, error: (e as Error).message.split("\n")[0] };
    }
    // media.version: перемалювати, коли довантажилося фото.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.text, open?.path, media.version, repo]);

  const dirty = open && open.text !== open.saved;

  return (
    <div className="grid h-full grid-cols-[16rem_1fr_1fr] grid-rows-[auto_1fr]">
      <header className="col-span-3 flex items-center gap-3 border-b border-line px-4 py-2">
        <button type="button" className="btn" onClick={onBack}>← Вікі</button>
        <span className="font-medium">{repo.full_name}</span>
        <span className="text-sm text-mute">{login}</span>
        <span className="ml-auto truncate text-sm text-mute">{status}</span>
        <button type="button" className="btn btn-primary" disabled={!dirty || busy} onClick={save} title="Ctrl+S">
          Опублікувати
        </button>
      </header>

      <nav className="overflow-y-auto border-r border-line p-3">
        {!list && <p className="p-2 text-sm text-mute">Завантажую…</p>}
        {home && (
          <button type="button" className="side-item mb-4 font-medium" aria-current={open?.path === home} onClick={() => pick(home, "index")}>
            Головна
          </button>
        )}
        {list?.length === 0 && <p className="p-2 text-sm text-mute">У репозиторії немає папки content/ з розділами.</p>}
        {list?.map((s) => (
          <section key={s.slug} className="mb-4">
            <h2 className="px-3 text-xs font-semibold tracking-wide text-mute uppercase">{s.slug}</h2>
            {s.products.map((p) => (
              <div key={p.slug} className="mt-1">
                <button type="button" className="side-item font-medium" aria-current={open?.path === p.product} onClick={() => pick(p.product, "product")}>
                  {p.slug}
                </button>
                {p.posts.map((f) => (
                  <button key={f.path} type="button" className="side-item pl-6 text-mute" aria-current={open?.path === f.path} onClick={() => pick(f.path, f.id)}>
                    {f.id}
                  </button>
                ))}
              </div>
            ))}
          </section>
        ))}
      </nav>

      <section className="flex min-h-0 flex-col border-r border-line">
        {open ? (
          <>
            <div className="border-b border-line px-4 py-2 text-sm text-mute">
              {open.path}
              {dirty && <span className="ml-2 text-mark">● змінено</span>}
            </div>
            <textarea
              className="min-h-0 flex-1 resize-none bg-bg p-4 font-mono text-sm leading-relaxed outline-none"
              spellCheck
              value={open.text}
              onChange={(e) => setOpen({ ...open, text: e.target.value })}
            />
          </>
        ) : (
          <p className="m-auto text-sm text-mute">Оберіть допис ліворуч</p>
        )}
      </section>

      <section className="overflow-y-auto p-6">
        {preview?.error && <p className="border border-mark p-4 text-sm text-mark">{preview.error}</p>}
        {preview?.post && (
          <article className="mx-auto max-w-3xl">
            {preview.post.hidden && <p className="mb-3 text-sm text-mark">Чернетка: на сайті не видно</p>}
            {preview.post.date && <p className="text-sm text-mute tabular-nums">{preview.post.date}</p>}
            <h2 className="mt-1 mb-6 text-2xl leading-snug font-semibold"><Rich text={preview.post.title} /></h2>
            <Blocks blocks={preview.post.blocks} />
          </article>
        )}
      </section>
    </div>
  );
}
