import { parsePost } from "@posticum/markup";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ROOT } from "./content";
import { readFile, type Repo, type TreeItem } from "./github";

/** Відкритий файл. sha: версія на GitHub, від якої правимо; null означає, що файлу там ще немає. */
export type Doc = { path: string; text: string; saved: string; sha: string | null; crlf?: boolean };

export const isNew = (d: Doc) => d.sha === null;
export const isDirty = (d: Doc) => isNew(d) || d.text !== d.saved;
/** Текст для GitHub: поле вводу працює з \n, а файл лишається з тими кінцями рядків, які мав. */
export const output = (d: Doc) => (d.crlf ? d.text.replace(/\n/g, "\r\n") : d.text);

type Docs = Record<string, Doc>;

const shaOf = (items: TreeItem[], path: string) => items.find((i) => i.type === "blob" && i.path === path)?.sha ?? null;
/** На GitHub уже не та версія, від якої почато правки. */
export const isConflict = (d: Doc, items: TreeItem[]) => isDirty(d) && shaOf(items, d.path) !== d.sha;

function restore(key: string): Docs {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") as Docs;
  } catch {
    return {};
  }
}

/**
 * Усі відкриті файли разом: між ними можна переходити, не втрачаючи правок.
 * Неопубліковане зберігається на цьому комп'ютері й чекає після перезапуску програми.
 */
export function useDrafts(repo: Repo, login: string) {
  const key = `posticum:drafts:${login}:${repo.full_name}`;
  const [docs, setDocs] = useState<Docs>(() => restore(key));
  const [unsaved, setUnsaved] = useState(false);

  const latest = useRef(docs);
  latest.current = docs;
  const store = useCallback(() => {
    const dirty = Object.fromEntries(Object.entries(latest.current).filter(([, d]) => isDirty(d)));
    try {
      if (Object.keys(dirty).length) localStorage.setItem(key, JSON.stringify(dirty));
      else localStorage.removeItem(key);
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  }, [key]);
  useEffect(() => {
    const t = setTimeout(store, 300);
    return () => clearTimeout(t);
  }, [docs, store]);
  useEffect(() => {
    addEventListener("pagehide", store);
    return () => {
      removeEventListener("pagehide", store);
      store();
    };
  }, [store]);

  const open = useCallback(
    async (path: string) => {
      const { text, sha } = await readFile(repo, path);
      const crlf = text.includes("\r\n");
      const lf = text.replace(/\r\n/g, "\n");
      setDocs((d) => (d[path] ? d : { ...d, [path]: { path, text: lf, saved: lf, sha, crlf } }));
      return sha;
    },
    [repo],
  );

  const edit = useCallback((path: string, text: string) => setDocs((d) => (d[path] ? { ...d, [path]: { ...d[path], text } } : d)), []);

  const create = useCallback((path: string, text: string) => setDocs((d) => ({ ...d, [path]: { path, text, saved: "", sha: null } })), []);

  const drop = useCallback(
    (paths: string[]) => setDocs((d) => Object.fromEntries(Object.entries(d).filter(([p]) => !paths.includes(p)))),
    [],
  );

  /** Після коміту: опублікований текст стає збереженим. Те, що дописали під час публікації, лишається зміною. */
  const published = useCallback((sent: Doc[], items: TreeItem[]) => {
    setDocs((d) => {
      const next = { ...d };
      for (const s of sent) if (next[s.path]) next[s.path] = { ...next[s.path], saved: s.text, sha: shaOf(items, s.path) };
      return next;
    });
  }, []);

  /** Лишити свою версію попри зміни на GitHub: далі правимо від свіжої, і публікація її замінить. */
  const keepMine = useCallback((path: string, items: TreeItem[]) => {
    setDocs((d) => {
      const sha = shaOf(items, path);
      // saved невідомий (текст із GitHub не завантажували), тому файл завжди лишається зміною.
      return d[path] ? { ...d, [path]: { ...d[path], sha, saved: "\0" } } : d;
    });
  }, []);

  /** Відкриті файли без правок, що застаріли після оновлення дерева, забуваємо: відкриються свіжими. */
  const refresh = useCallback((items: TreeItem[]) => {
    setDocs((d) => {
      const keep = Object.entries(d).filter(([p, doc]) => isDirty(doc) || shaOf(items, p) === doc.sha);
      return keep.length === Object.keys(d).length ? d : Object.fromEntries(keep);
    });
  }, []);

  const changes = useMemo(() => Object.values(docs).filter(isDirty).sort((a, b) => a.path.localeCompare(b.path, "uk", { numeric: true })), [docs]);

  return { docs, changes, unsaved, open, edit, create, drop, published, keepMine, refresh };
}

/** Дерево разом із ще не опублікованими файлами: нова сторінка видна в навігації одразу. */
export function withDrafts(items: TreeItem[], paths: string[]): TreeItem[] {
  const known = new Set(items.map((i) => i.path));
  const extra: TreeItem[] = [];
  const add = (path: string, type: TreeItem["type"]) => {
    if (known.has(path)) return;
    known.add(path);
    extra.push({ path, type, sha: "" });
  };
  for (const p of paths) {
    const parts = p.split("/");
    for (let i = 1; i < parts.length; i++) add(parts.slice(0, i).join("/"), "tree");
    add(p, "blob");
  }
  return extra.length ? [...items, ...extra] : items;
}

/** Описи нового розділу й нової сторінки, без яких файл не з'явиться на сайті. */
export function parentsOf(path: string, changes: Doc[]): string[] {
  const [root, section, page, post] = path.split("/");
  if (root !== ROOT) return [];
  const need = [page && `${ROOT}/${section}/repo.md`, post && `${ROOT}/${section}/${page}/product.md`];
  return need.filter((p): p is string => !!p && p !== path && changes.some((c) => c.path === p && isNew(c)));
}

/** Файли, які зникнуть разом із цим: для нового розділу чи сторінки це все нове всередині. */
export function dropWith(doc: Doc, changes: Doc[]): string[] {
  const name = doc.path.split("/").pop();
  if (!isNew(doc) || (name !== "repo.md" && name !== "product.md")) return [doc.path];
  const dir = doc.path.slice(0, doc.path.lastIndexOf("/") + 1);
  return [doc.path, ...changes.filter((c) => c !== doc && isNew(c) && c.path.startsWith(dir)).map((c) => c.path)];
}

/** Помилка, через яку сайт не збереться, або порожній рядок. Перевірка та сама, що й під час збірки. */
export function problemOf(doc: Doc, items: TreeItem[]): string {
  if (!doc.path.startsWith(`${ROOT}/`) || !doc.path.endsWith(".md")) return "";
  const dir = doc.path.slice(0, doc.path.lastIndexOf("/"));
  const need = (file: string) => {
    const at: string[] = [];
    for (const part of `${dir}/${file}`.split("/")) part === ".." ? at.pop() : part !== "." && at.push(part);
    if (!items.some((i) => i.type === "blob" && i.path === at.join("/"))) throw new Error(`Немає файлу «${file}» поруч із текстом`);
    return "";
  };
  try {
    parsePost(
      { name: doc.path.split("/").pop()!, strict: true, image: (f) => ({ src: need(f), width: 1, height: 1 }), video: need },
      doc.path.split("/").pop()!.slice(0, -3),
      doc.text,
    );
    return "";
  } catch (e) {
    return (e as Error).message.split("\n")[0];
  }
}
