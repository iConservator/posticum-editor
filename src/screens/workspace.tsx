import { parsePost, type Source } from "@posticum/markup";
import { Blocks, Rich } from "@posticum/markup/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Account } from "../App";
import { ROOT, sections, siteFiles, type ProductDir, type Section } from "../content";
import { isDirty, isNew, dropWith, parentsOf, output, useDrafts, withDrafts, type Doc } from "../drafts";
import { commitFiles, Conflict, tree, writeBytes, type Repo, type TreeItem } from "../github";
import { useMedia } from "../media";
import { Avatar, Brand, Icon, ProfileMenu, Progress, Skeleton, type IconName } from "../ui";
import { Access } from "./access";
import { autoMessage, Changes, filesLabel, selection, short } from "./changes";
import { CreateDialog, type Create } from "./create";
import { MediaView } from "./media-view";

/** Що відкрито в головній частині вікна. */
export type View =
  | { kind: "file"; path: string; id: string; title: string; code?: boolean }
  | { kind: "media"; title: string; dir: string; files: string[]; single?: boolean }
  | { kind: "changes" }
  | { kind: "access" };

type Tree = { items: TreeItem[]; list: Section[]; site: ReturnType<typeof siteFiles> };

const viewKey = (v: View | null) => (!v ? "welcome" : v.kind === "file" ? `file:${v.path}` : v.kind === "media" ? `media:${v.dir}:${v.title}` : v.kind);
const postsLabel = (n: number) => {
  const f = new Intl.PluralRules("uk").select(n);
  return `${n} ${f === "one" ? "допис" : f === "few" ? "дописи" : "дописів"}`;
};

/** Вигляд для файлу за його шляхом: з навігації, списку змін чи після створення. */
function fileView(path: string): View {
  const parts = path.split("/");
  const id = parts.pop()!.replace(/\.md$/, "");
  if (!path.endsWith(".md")) return { kind: "file", path, id: "config", title: "Налаштування сайту", code: true };
  const title = id === "repo" ? `Розділ «${parts.pop()}»` : id === "product" ? `Сторінка «${parts.pop()}»` : parts.length < 2 ? "Головна сторінка" : id;
  return { kind: "file", path, id, title };
}

/** Коротка назва для вкладки: опис розділу чи сторінки називається їхньою папкою. */
const tabName = (path: string) => path.replace(/\/(repo|product)\.md$/, "").split("/").pop()!.replace(/\.md$/, "");

/** Робоче місце: навігація по вікі зліва, текст і перегляд «як на сайті» справа. */
export function Workspace({ repo, account, onBack }: { repo: Repo; account: Account; onBack: () => void }) {
  const [remote, setRemote] = useState<TreeItem[] | null>(null);
  const [treeError, setTreeError] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [openError, setOpenError] = useState("");
  /** Росте з кожним оновленням: файл, який не відкрився, пробуємо ще раз. */
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [creating, setCreating] = useState<Create | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const media = useMedia(repo);
  const drafts = useDrafts(repo, account.login);
  const { docs, changes, open, refresh } = drafts;
  const canPush = repo.permissions?.push !== false;

  const reload = useCallback(
    (quiet = false) => {
      setTreeError("");
      setAttempt((n) => n + 1);
      if (!quiet) setRemote(null);
      return tree(repo).then(
        (items) => {
          setRemote(items);
          refresh(items);
        },
        (e) => setTreeError(String(e)),
      );
    },
    [repo, refresh],
  );
  useEffect(() => void reload(), [reload]);

  // Навігація бачить і ще не опубліковані файли. Рядок замість масиву: дерево не перераховується на кожну літеру.
  const added = changes.filter(isNew).map((c) => c.path).join("\n");
  const data = useMemo<Tree | null>(() => {
    if (!remote) return null;
    const items = withDrafts(remote, added ? added.split("\n") : []);
    return { items, list: sections(items), site: siteFiles(items) };
  }, [remote, added]);

  const path = view?.kind === "file" ? view.path : null;
  const doc = path ? (docs[path] ?? null) : null;
  const dirty = !!doc && isDirty(doc);
  const loading = !!path && !doc && !openError;

  // Відкритий файл завантажується, якщо його ще немає серед відкритих (або його правки щойно скасували).
  const missing = path && !doc ? path : null;
  useEffect(() => {
    if (!missing) return;
    let gone = false;
    setOpenError("");
    open(missing).then(
      // Файл міг бути новішим за дерево: інакше він одразу виглядав би зміненим на GitHub.
      (sha) => setRemote((r) => r && r.map((i) => (i.path === missing && i.sha !== sha ? { ...i, sha } : i))),
      (e) => !gone && setOpenError(String(e)),
    );
    return () => void (gone = true);
  }, [missing, open, attempt]);

  /** Перехід нічого не питає: правки лишаються в чернетках. */
  const go = useCallback((next: View | null) => {
    setNote(null);
    setView((now) => (viewKey(now) === viewKey(next) ? now : next));
  }, []);

  const publish = useCallback(
    async (files: Doc[], text: string) => {
      if (!files.length || busy || !canPush) return;
      setBusy(true);
      setNote(null);
      try {
        const items = await commitFiles(repo, files.map((f) => ({ path: f.path, text: output(f), base: f.sha })), text.trim() || autoMessage(files));
        drafts.published(files, items);
        setRemote(items);
        setMessage("");
        setNote({ text: `Опубліковано ${filesLabel(files.length)} одним комітом. GitHub Actions оновить сайт за хвилину-дві.` });
      } catch (e) {
        if (e instanceof Conflict) {
          setRemote(e.items);
          setView({ kind: "changes" });
          setNote({ text: "Нічого не опубліковано: деякі файли тим часом змінили на GitHub. Виберіть, яку версію лишити.", bad: true });
        } else setNote({ text: String(e), bad: true });
      } finally {
        setBusy(false);
      }
    },
    [busy, canPush, drafts.published, repo],
  );

  const picked = useMemo(() => selection(changes, skip).files, [changes, skip]);
  /** Ctrl+S: у списку змін публікує вибране, у редакторі лише відкритий файл (з описом нової сторінки чи розділу). */
  const save = useCallback(() => {
    if (view?.kind === "changes") return publish(picked, message);
    if (!doc || !dirty) return;
    const need = parentsOf(doc.path, changes);
    return publish(changes.filter((c) => c.path === doc.path || need.includes(c.path)), "");
  }, [view, picked, message, doc, dirty, changes, publish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") {
        e.preventDefault();
        if (!creating) void save();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [save, creating]);

  const discard = (d: Doc) => {
    const paths = dropWith(d, changes);
    const what = isNew(d)
      ? `Прибрати ${paths.length > 1 ? `${filesLabel(paths.length)}, які ще не опубліковано` : `новий файл ${short(d.path)}`}?`
      : `Скасувати правки в ${short(d.path)}? Повернеться версія з GitHub.`;
    if (!confirm(what)) return;
    drafts.drop(paths);
    setNote(null);
    // Нового файлу на GitHub немає: показувати більше нічого.
    if (isNew(d) && view?.kind === "file" && paths.includes(view.path)) setView(null);
    if (isNew(d) && view?.kind === "media" && paths.some((p) => p === `${view.dir}/product.md`)) setView(null);
  };

  /** Завантажує фото в папку одним комітом на файл. Повертає імена, під якими вони лягли. */
  const upload = useCallback(
    async (dir: string, files: File[], replace?: { path: string; sha: string }) => {
      setBusy(true);
      const names: string[] = [];
      try {
        for (const f of files) {
          const name = replace ? replace.path.split("/").pop()! : safeName(f.name, data?.items ?? [], dir);
          const path = replace?.path ?? `${dir}/${name}`;
          await writeBytes(repo, path, await f.arrayBuffer(), `[+] ${short(path)}`, replace?.sha);
          media.forget(path);
          names.push(name);
        }
        setNote({ text: names.length === 1 ? `Фото «${names[0]}» завантажено` : `Завантажено фото: ${names.length}` });
        await reload(true);
      } catch (e) {
        setNote({ text: String(e), bad: true });
      } finally {
        setBusy(false);
      }
      return names;
    },
    [data, media, reload, repo],
  );

  // Тека з файлами поточного списку фото: після завантаження список оновлюється з дерева.
  const liveView = useMemo<View | null>(() => {
    if (view?.kind !== "media" || view.single || !data) return view;
    const files = data.items.filter((i) => i.type === "blob" && i.path.startsWith(view.dir + "/") && !i.path.slice(view.dir.length + 1).includes("/")).map((i) => i.path);
    return { ...view, files: files.filter((f) => /\.(png|jpe?g|webp|avif|gif|svg|mp4|webm)$/i.test(f)) };
  }, [view, data]);

  return (
    <div className="flex h-full flex-col">
      <Progress on={loading || busy || (!data && !treeError)} />
      <header className="topbar">
        <Brand onClick={onBack} />
        <span className="text-line">/</span>
        <span className="flex min-w-0 items-center gap-2">
          <Avatar user={repo.owner} size={20} />
          <span className="truncate font-medium">{repo.full_name}</span>
          {repo.private && <Icon name="lock" className="icon-xs text-mute" />}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" className="btn" disabled={!data || !canPush} onClick={() => setCreating(createAt(view))}>
            <Icon name="plus" /> Створити
          </button>
          {view?.kind === "file" && (
            <button type="button" className="btn" disabled={!dirty || busy || !canPush} onClick={save} title="Опублікувати лише цей файл (Ctrl+S)">
              <Icon name="upload" /> {busy ? "Публікую…" : "Опублікувати файл"}
            </button>
          )}
          {changes.length > 0 && view?.kind !== "changes" && (
            <button type="button" className="btn btn-primary" onClick={() => go({ kind: "changes" })}>
              Усі зміни <span className="tabular-nums">{changes.length}</span>
            </button>
          )}
          <ProfileMenu user={account.user} login={account.login} installUrl={account.installUrl} onSignOut={account.signOut} />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[17rem_minmax(0,1fr)]">
        <Sidebar repo={repo} data={data} error={treeError} view={view} changes={changes} onGo={go} onReload={() => reload()} onCreate={canPush ? setCreating : undefined} />

        <main key={viewKey(view)} className="view-in min-h-0 overflow-hidden">
          {!view ? (
            <Welcome data={data} onGo={go} />
          ) : view.kind === "changes" ? (
            <Changes
              changes={changes}
              items={remote ?? []}
              skip={skip}
              message={message}
              busy={busy || !remote}
              canPush={canPush}
              note={drafts.unsaved ? { text: "Чернетки не вміщаються у сховище програми: опублікуйте їх, перш ніж закривати вікно.", bad: true } : note}
              onSkip={setSkip}
              onMessage={setMessage}
              onOpen={(p) => go(fileView(p))}
              onDiscard={discard}
              onKeepMine={(p) => {
                drafts.keepMine(p, remote ?? []);
                setNote(null);
              }}
              onPublish={() => void publish(picked, message)}
            />
          ) : view.kind === "access" ? (
            <Access repo={repo} account={account} />
          ) : liveView?.kind === "media" ? (
            <MediaView
              view={liveView}
              media={media}
              items={data?.items ?? []}
              busy={busy}
              note={note}
              onUpload={upload}
            />
          ) : view.kind === "file" ? (
            <Editor
              repo={repo}
              view={view}
              doc={doc}
              error={openError}
              note={note}
              changes={changes}
              media={media}
              onText={(text) => drafts.edit(view.path, text)}
              onUpload={upload}
              onOpen={(p) => go(fileView(p))}
              onDiscard={busy ? undefined : discard}
            />
          ) : null}
        </main>
      </div>
      {creating && data && (
        <CreateDialog
          start={creating}
          list={data.list}
          onClose={() => setCreating(null)}
          onCreate={(p, text) => {
            drafts.create(p, text);
            setCreating(null);
            go(fileView(p));
          }}
        />
      )}
    </div>
  );
}

/** Місце для нового файлу з того, що зараз відкрито: на сторінці це допис, у розділі сторінка. */
function createAt(view: View | null): Create {
  const at = view?.kind === "file" ? view.path : view?.kind === "media" ? `${view.dir}/` : "";
  const [root, section, page, file] = at.split("/");
  if (root !== ROOT || page === undefined) return { kind: "post" };
  return file === undefined ? { kind: "page", section } : { kind: "post", section, page };
}

/** Ім'я для нового фото: латиниця без пробілів, без збігу з наявними файлами. */
function safeName(name: string, items: TreeItem[], dir: string) {
  const dot = name.lastIndexOf(".");
  const ext = (dot > 0 ? name.slice(dot + 1) : "png").toLowerCase();
  const base =
    (dot > 0 ? name.slice(0, dot) : name)
      .normalize("NFKD")
      .replace(/[^\w-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "photo";
  const taken = new Set(items.map((i) => i.path));
  let n = `${base}.${ext}`;
  for (let i = 2; taken.has(`${dir}/${n}`); i++) n = `${base}-${i}.${ext}`;
  return n;
}

/* ---------- бічна панель ---------- */

function Sidebar({
  repo,
  data,
  error,
  view,
  changes,
  onGo,
  onReload,
  onCreate,
}: {
  repo: Repo;
  data: Tree | null;
  error: string;
  view: View | null;
  changes: Doc[];
  onGo: (v: View | null) => void;
  onReload: () => void;
  /** Немає права запису: кнопок створення не показуємо. */
  onCreate?: (c: Create) => void;
}) {
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const current = viewKey(view);
  const dirty = new Set(changes.map((c) => c.path));
  const inside = (dir: string) => changes.some((c) => c.path.startsWith(dir + "/"));

  // Відкритий файл завжди видно: його сторінка розгортається сама.
  useEffect(() => {
    if (view?.kind !== "file" && view?.kind !== "media") return;
    const at = view.kind === "file" ? view.path : view.dir + "/";
    const p = data?.list.flatMap((s) => s.products).find((p) => at.startsWith(p.dir + "/"));
    if (p) setOpen((o) => (o.has(p.dir) ? o : new Set(o).add(p.dir)));
    const s = data?.list.find((s) => at.startsWith(`${ROOT}/${s.slug}/`));
    if (s) setShut((x) => (x.has(s.slug) ? new Set([...x].filter((k) => k !== s.slug)) : x));
  }, [view, data]);

  const toggle = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  };

  const Item = ({ v, icon, children, sub }: { v: View; icon: IconName; children: React.ReactNode; sub?: string }) => (
    <button type="button" className="nav-item" aria-current={viewKey(v) === current} onClick={() => onGo(v)}>
      <Icon name={icon} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {sub && <span className="nav-sub">{sub}</span>}
      {v.kind === "file" && dirty.has(v.path) && <span className="dot" title="Не опубліковано" />}
    </button>
  );

  const posts = data?.list.reduce((n, s) => n + s.products.reduce((m, p) => m + p.posts.length, 0), 0) ?? 0;

  return (
    <nav className="sidebar" aria-label="Вміст вікі">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-6">
        <button type="button" className="nav-item mb-2" aria-current={current === "welcome"} onClick={() => onGo(null)}>
          <Icon name="home" />
          <span className="flex-1 truncate">Огляд</span>
        </button>
        {(changes.length > 0 || current === "changes") && (
          <button type="button" className="nav-item mb-2" aria-current={current === "changes"} onClick={() => onGo({ kind: "changes" })}>
            <Icon name="upload" />
            <span className="flex-1 truncate">Зміни</span>
            <span className="nav-sub">{changes.length}</span>
          </button>
        )}

        <p className="nav-group">Сайт</p>
        {!data && !error && <NavSkeleton rows={3} />}
        {data && (
          <>
            {data.site.home ? (
              <Item v={{ kind: "file", path: data.site.home, id: "index", title: "Головна сторінка" }} icon="page">Головна сторінка</Item>
            ) : null}
            {data.site.config && (
              <Item v={{ kind: "file", path: data.site.config, id: "config", title: "Налаштування сайту", code: true }} icon="gear">
                Налаштування сайту
              </Item>
            )}
            <Item v={{ kind: "media", title: "Логотип", dir: "public", files: data.site.logo ? [data.site.logo] : [], single: true }} icon="photo">
              Логотип
            </Item>
            <Item v={{ kind: "access" }} icon="people">Доступ</Item>
          </>
        )}

        <div className="nav-group flex items-center">
          <span className="flex-1">Розділи</span>
          {data && <span className="font-normal normal-case tracking-normal">{postsLabel(posts)}</span>}
          {data && onCreate && (
            <button type="button" className="icon-button -my-1 -mr-2 ml-1" title="Новий розділ" aria-label="Новий розділ" onClick={() => onCreate({ kind: "section" })}>
              <Icon name="plus" className="icon-sm" />
            </button>
          )}
        </div>
        {error && (
          <div className="note note-bad mx-1 text-sm">
            {error}
            <button type="button" className="link mt-1 block" onClick={onReload}>Спробувати ще раз</button>
          </div>
        )}
        {!data && !error && <NavSkeleton rows={6} nested />}
        {data?.list.length === 0 && <p className="px-3 py-2 text-sm text-mute">Розділів ще немає. Створіть перший кнопкою «+».</p>}
        {data?.list.map((s) => {
          const closed = shut.has(s.slug);
          return (
            <section key={s.slug} className="nav-section">
              <div className="nav-row">
                <button type="button" className="nav-toggle" aria-expanded={!closed} onClick={() => setShut((x) => toggle(x, s.slug))}>
                  <Icon name="chevron" className="icon-sm nav-chevron" />
                  <Icon name="folder" />
                  <span className="min-w-0 flex-1 truncate font-medium">{s.slug}</span>
                  {(closed ? inside(`${ROOT}/${s.slug}`) : dirty.has(s.repoMd)) && <span className="dot" title="Не опубліковано" />}
                </button>
                {onCreate && (
                  <button type="button" className="nav-action" title={`Нова сторінка в «${s.slug}»`} aria-label={`Нова сторінка в «${s.slug}»`} onClick={() => onCreate({ kind: "page", section: s.slug })}>
                    <Icon name="plus" className="icon-sm" />
                  </button>
                )}
                <button
                  type="button"
                  className="nav-action"
                  title="Опис розділу (repo.md)"
                  aria-current={current === `file:${s.repoMd}`}
                  onClick={() => onGo({ kind: "file", path: s.repoMd, id: "repo", title: `Розділ «${s.slug}»` })}
                >
                  <Icon name="text" className="icon-sm" />
                </button>
              </div>
              <Collapse open={!closed}>
                {s.products.length === 0 && <p className="nav-empty">Немає сторінок</p>}
                {s.products.map((p) => (
                  <Product
                    key={p.dir}
                    p={p}
                    open={open.has(p.dir)}
                    current={current}
                    dirty={dirty}
                    changed={inside(p.dir)}
                    onCreate={onCreate && (() => onCreate({ kind: "post", section: s.slug, page: p.slug }))}
                    onToggle={() => setOpen((x) => toggle(x, p.dir))}
                    onGo={onGo}
                  />
                ))}
              </Collapse>
            </section>
          );
        })}
      </div>
      <div className="flex items-center gap-2 border-t border-line px-4 py-2 text-xs text-mute">
        <button type="button" className="link flex items-center gap-1.5" onClick={onReload} disabled={!data && !error}>
          <Icon name="refresh" className="icon-xs" /> Оновити
        </button>
        <button type="button" className="link ml-auto flex items-center gap-1.5" onClick={() => openUrl(repo.html_url)}>
          GitHub <Icon name="external" className="icon-xs" />
        </button>
      </div>
    </nav>
  );
}

function Product({
  p,
  open,
  current,
  dirty,
  changed,
  onToggle,
  onGo,
  onCreate,
}: {
  p: ProductDir;
  open: boolean;
  current: string;
  dirty: Set<string>;
  changed: boolean;
  onToggle: () => void;
  onGo: (v: View) => void;
  onCreate?: () => void;
}) {
  const desc: View = { kind: "file", path: p.product, id: "product", title: `Сторінка «${p.slug}»` };
  const photos: View = { kind: "media", title: `Фото: ${p.slug}`, dir: p.dir, files: p.media };
  const here = current.startsWith(`file:${p.dir}/`) || current.startsWith(`media:${p.dir}:`);
  return (
    <div className="nav-product" data-here={here || undefined}>
      <button type="button" className="nav-toggle" aria-expanded={open} onClick={onToggle}>
        <Icon name="chevron" className="icon-sm nav-chevron" />
        <span className="min-w-0 flex-1 truncate">{p.slug}</span>
        {!open && changed && <span className="dot" title="Не опубліковано" />}
        <span className="nav-sub">{p.posts.length}</span>
      </button>
      <Collapse open={open}>
        <div className="nav-tools">
          <button type="button" className="tool" aria-current={viewKey(desc) === current} onClick={() => onGo(desc)}>
            <Icon name="text" className="icon-sm" /> Опис
            {dirty.has(p.product) && <span className="dot" title="Не опубліковано" />}
          </button>
          <button type="button" className="tool" aria-current={viewKey(photos) === current} onClick={() => onGo(photos)}>
            <Icon name="photo" className="icon-sm" /> Фото <span className="text-mute">{p.media.length}</span>
          </button>
        </div>
        <ul className="nav-posts">
          {p.posts.length === 0 && <li className="nav-empty">Дописів поки немає</li>}
          {p.posts.map((f) => {
            const v: View = { kind: "file", path: f.path, id: f.id, title: f.id };
            return (
              <li key={f.path}>
                <button type="button" className="nav-post" aria-current={viewKey(v) === current} onClick={() => onGo(v)}>
                  <span className="min-w-0 flex-1 truncate">{f.id}</span>
                  {dirty.has(f.path) && <span className="dot" title="Не опубліковано" />}
                </button>
              </li>
            );
          })}
          {onCreate && (
            <li>
              <button type="button" className="nav-post nav-new" onClick={onCreate}>
                <Icon name="plus" className="icon-xs" /> Новий допис
              </button>
            </li>
          )}
        </ul>
      </Collapse>
    </div>
  );
}

/** Плавне розгортання: висота анімується через grid-template-rows. */
function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div className="reveal" data-open={open || undefined} inert={!open}>
      <div>{children}</div>
    </div>
  );
}

function NavSkeleton({ rows, nested = false }: { rows: number; nested?: boolean }) {
  return (
    <div aria-hidden className="space-y-2.5 px-3 py-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={`block h-4 ${nested && i % 3 ? "ml-6 w-3/5" : "w-4/5"}`} />
      ))}
    </div>
  );
}

/* ---------- огляд ---------- */

function Welcome({ data, onGo }: { data: Tree | null; onGo: (v: View) => void }) {
  const stats = data && {
    sections: data.list.length,
    pages: data.list.reduce((n, s) => n + s.products.length, 0),
    posts: data.list.reduce((n, s) => n + s.products.reduce((m, p) => m + p.posts.length, 0), 0),
    photos: data.list.reduce((n, s) => n + s.products.reduce((m, p) => m + p.media.length, 0), 0),
  };
  const cards: [string, number | undefined][] = [
    ["Розділи", stats?.sections],
    ["Сторінки", stats?.pages],
    ["Дописи", stats?.posts],
    ["Фото", stats?.photos],
  ];
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-10 pt-12 pb-16">
        <h1 className="text-3xl font-semibold tracking-tight rise">Огляд вікі</h1>
        <p className="mt-2 text-mute rise" style={{ "--i": 1 } as React.CSSProperties}>
          Оберіть ліворуч допис, опис сторінки чи її фото. Змінюйте скільки завгодно файлів: вони чекають у «Змінах» і публікуються одним комітом.
        </p>
        <div className="mt-8 grid grid-cols-4 gap-3">
          {cards.map(([name, n], i) => (
            <div key={name} className="stat rise" style={{ "--i": i + 2 } as React.CSSProperties}>
              {n === undefined ? <Skeleton className="block h-8 w-10" /> : <span className="text-3xl font-semibold tabular-nums">{n}</span>}
              <span className="text-sm text-mute">{name}</span>
            </div>
          ))}
        </div>
        {data?.site.home && (
          <button
            type="button"
            className="shortcut mt-8 rise"
            style={{ "--i": 6 } as React.CSSProperties}
            onClick={() => onGo({ kind: "file", path: data.site.home!, id: "index", title: "Головна сторінка" })}
          >
            <Icon name="page" />
            <span className="flex-1">
              <span className="block font-medium">Головна сторінка</span>
              <span className="block text-sm text-mute">Перша вкладка сайту: content/index.md</span>
            </span>
            <Icon name="chevron" />
          </button>
        )}
        <div className="mt-8 rounded-[14px] border border-line p-5 text-sm leading-relaxed text-mute rise" style={{ "--i": 7 } as React.CSSProperties}>
          <p className="font-medium text-ink">Підказки</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><kbd>Ctrl</kbd>+<kbd>S</kbd> публікує відкритий файл, а на сторінці «Зміни» всі вибрані.</li>
            <li>«Створити» додає допис, сторінку чи розділ. На GitHub вони з'являться після публікації.</li>
            <li>Фото можна вставити з буфера або перетягнути прямо в поле тексту: воно одразу завантажиться на GitHub поруч із дописом.</li>
            <li>Крапка біля назви в навігації означає неопубліковані зміни.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ---------- редактор ---------- */

function Editor({
  repo,
  view,
  doc,
  error,
  note,
  changes,
  media,
  onText,
  onUpload,
  onOpen,
  onDiscard,
}: {
  repo: Repo;
  view: Extract<View, { kind: "file" }>;
  doc: Doc | null;
  error: string;
  note: { text: string; bad?: boolean } | null;
  changes: Doc[];
  media: ReturnType<typeof useMedia>;
  onText: (t: string) => void;
  onUpload: (dir: string, files: File[]) => Promise<string[]>;
  onOpen: (path: string) => void;
  onDiscard?: (doc: Doc) => void;
}) {
  const dirty = !!doc && isDirty(doc);
  const now = useRef("");
  now.current = doc?.text ?? "";
  const here = useRef<HTMLButtonElement>(null);
  // void: у нових Chromium scrollIntoView повертає проміс, а React чекає тут лише функцію очищення.
  useEffect(() => void here.current?.scrollIntoView({ block: "nearest", inline: "nearest" }), []);
  const [tab, setTab] = useState<"text" | "view">("text");
  const area = useRef<HTMLTextAreaElement>(null);
  const dir = view.path.slice(0, view.path.lastIndexOf("/"));

  // Розбір за тими самими правилами, що й на сайті. Помилка показується замість перегляду, а не зупиняє роботу.
  const preview = useMemo(() => {
    if (!doc || view.code) return null;
    const from: Source = {
      name: doc.path,
      strict: false,
      image: (file) => media.get(`${dir}/${file}`),
      video: (file) => `https://raw.githubusercontent.com/${repo.full_name}/${encodeURIComponent(repo.default_branch)}/${dir}/${encodeURIComponent(file)}`,
    };
    try {
      return { post: parsePost(from, view.id, doc.text), error: "" };
    } catch (e) {
      return { post: null, error: (e as Error).message.split("\n")[0] };
    }
    // media.version: перемалювати, коли довантажилося фото.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.text, doc?.path, media.version, view, repo]);

  async function addPhotos(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length || !doc) return;
    const el = area.current;
    const at = el?.selectionStart ?? doc.text.length;
    const names = await onUpload(dir, images);
    if (!names.length) return;
    // Рядок «файл | підпис»: окремим абзацом, як у FORMAT.md.
    // Поки фото вантажилося, текст могли змінити: вставляємо в те, що є зараз.
    const text = now.current;
    const before = text.slice(0, at);
    const insert = `${before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : ""}${names.join("\n")}\n\n`;
    onText(before + insert + text.slice(at));
  }

  const crumbs = short(view.path).split("/");

  return (
    <div className="flex h-full flex-col">
      {changes.length > 0 && (
        <nav className="filebar" aria-label="Неопубліковані файли">
          {changes.map((c) => (
            <button
              key={c.path}
              type="button"
              className="file-tab"
              title={c.path}
              aria-current={c.path === view.path}
              ref={c.path === view.path ? here : undefined}
              onClick={() => c.path !== view.path && onOpen(c.path)}
            >
              <span className="truncate">{tabName(c.path)}</span>
              <span className="dot" />
            </button>
          ))}
        </nav>
      )}
      <div className="flex min-h-0 flex-1 flex-col px-6 pt-2 pb-5">
        <div className="path">
          {crumbs.map((c, i) => (
            <span key={i} className={i === crumbs.length - 1 ? "text-ink" : ""}>
              {i > 0 && <span className="mx-1.5 text-line">/</span>}
              {c}
            </span>
          ))}
          {doc && (
            <span className={`chip ml-3 ${dirty ? "chip-mark" : ""}`}>
              {dirty ? (isNew(doc) ? "Новий файл" : "Не опубліковано") : preview?.post?.hidden ? "Чернетка" : "Опубліковано"}
            </span>
          )}
          {dirty && onDiscard && (
            <button type="button" className="link ml-3 text-sm" onClick={() => onDiscard(doc)}>
              {isNew(doc) ? "Прибрати файл" : "Скасувати правки"}
            </button>
          )}
          {!view.code && (
            <div className="tabs ml-auto" role="group" aria-label="Вигляд">
              <button type="button" aria-pressed={tab === "text"} onClick={() => setTab("text")}>Текст</button>
              <button type="button" aria-pressed={tab === "view"} onClick={() => setTab("view")}>Перегляд</button>
            </div>
          )}
        </div>
        {note && <p className={`note mb-3 ${note.bad ? "note-bad" : "note-ok"}`} role="status">{note.text}</p>}

        {error ? (
          <p className="note note-bad">{error}</p>
        ) : !doc ? (
          <div className="panes" data-code={view.code || undefined} aria-busy>
            <Skeleton className="block rounded-[14px]" />
            {!view.code && (
              <div className="pane-view">
                <PreviewSkeleton />
              </div>
            )}
          </div>
        ) : (
          <div className="panes" data-tab={tab} data-code={view.code || undefined}>
            <textarea
              ref={area}
              value={doc.text}
              aria-label="Текст"
              spellCheck={!view.code}
              lang="uk"
              onChange={(e) => onText(e.target.value)}
              onPaste={(e) => {
                const files = [...e.clipboardData.files];
                // Текст із Word приходить разом із картинкою: тоді потрібен текст.
                if (view.code || !files.length || e.clipboardData.types.includes("text/plain")) return;
                e.preventDefault();
                void addPhotos(files);
              }}
              onDragOver={(e) => !view.code && e.dataTransfer.types.includes("Files") && e.preventDefault()}
              onDrop={(e) => {
                if (view.code || !e.dataTransfer.files.length) return;
                e.preventDefault();
                void addPhotos([...e.dataTransfer.files]);
              }}
            />
            {!view.code && (
              <section aria-label="Перегляд" className="pane-view">
                {preview?.error ? (
                  <p className="note note-bad">{preview.error}</p>
                ) : preview?.post ? (
                  <article className="fade-in">
                    {preview.post.hidden && <p className="mb-3 text-sm text-mark">Чернетка: на сайті не видно</p>}
                    {preview.post.date && <p className="text-sm text-mute tabular-nums">{preview.post.date}</p>}
                    <h2 className="mt-1 mb-6 text-2xl leading-snug font-semibold"><Rich text={preview.post.title} /></h2>
                    <Blocks blocks={preview.post.blocks} />
                  </article>
                ) : (
                  <PreviewSkeleton />
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function PreviewSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <Skeleton className="block h-4 w-24" />
      <Skeleton className="block h-8 w-3/4" />
      {["w-full", "w-11/12", "w-full", "w-2/3"].map((w, i) => (
        <Skeleton key={i} className={`block h-4 ${w}`} />
      ))}
      <Skeleton className="block aspect-video w-full" />
      {["w-full", "w-5/6"].map((w, i) => (
        <Skeleton key={i} className={`block h-4 ${w}`} />
      ))}
    </div>
  );
}
