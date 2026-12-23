import { frontMatter } from "@posticum/markup";
import { useEffect, useMemo, useState } from "react";
import type { ProductDir, Section } from "./content";
import type { Doc } from "./drafts";
import { readFile, type Repo, type TreeItem } from "./github";

/**
 * Сторінка в кількох розділах. Папка в неї одна, а поле sections у product.md називає додаткові розділи,
 * де сайт теж показує її картку.
 */

const FRONT = /^(\uFEFF?---[ \t]*\n)([\s\S]*?)(\n?---[ \t]*(?:\n|$))/;
/** Поле в будь-якому записі: [a, b] в одному чи кількох рядках або список із дефісами. */
const FIELD = /^sections[ \t]*:(?:[ \t]*\[[^\]]*\][^\n]*|[^\n]*(?:\n(?:[ \t]+[^\n]*|-[ \t][^\n]*))*)(?:\n|$)/m;

/** Додаткові розділи з тексту product.md. Поламана шапка: null, бо їх просто не видно. */
export function extraSections(text: string, home: string): string[] | null {
  try {
    const v = frontMatter(text).data.sections;
    const list = Array.isArray(v) ? v : v == null ? [] : [v];
    return [...new Set(list.map((x) => String(x ?? "")))].filter((x) => x && x !== home);
  } catch {
    return null;
  }
}

/** Слово, яке YAML прочитає як рядок. Решту беремо в лапки: 2024 чи true інакше стали б числом і прапорцем. */
const word = (s: string) => (/^[a-z][a-z0-9-]*$/i.test(s) && !/^(?:true|false|null|yes|no|on|off|y|n)$/i.test(s) ? s : JSON.stringify(s));

/** Той самий текст з іншими розділами: решта шапки лишається, як була. */
export function withSections(text: string, list: string[]): string {
  const line = list.length ? `sections: [${list.map(word).join(", ")}]\n` : "";
  const m = text.match(FRONT);
  if (!m) return line ? `---\n${line}---\n\n${text}` : text;
  const body = m[2] && `${m[2]}\n`;
  const next = FIELD.test(body) ? body.replace(FIELD, () => line) : body + line;
  return m[1] + next + m[3].replace(/^\n/, "") + text.slice(m[0].length);
}

/* ---------- де ще показано сторінки ---------- */

export type Guest = { page: ProductDir; home: string };

const KEY = "posticum:sections";
type Cache = Record<string, string[]>;
function restore(): Cache {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Cache;
  } catch {
    return {};
  }
}

/**
 * Сторінки-гості для кожного розділу. Описи сторінок читаються з GitHub по одному разу на версію файлу,
 * а для відкритих береться текст із редактора, тож зміна видна в навігації одразу.
 */
export function useGuests(repo: Repo, items: TreeItem[], list: Section[], docs: Record<string, Doc>): Map<string, Guest[]> {
  // Ключ: репозиторій і версія файлу. Однаковий вміст у різних розділах читається однаково, тому home відсіюється пізніше.
  const [known, setKnown] = useState<Cache>(restore);
  const shas = useMemo(() => new Map(items.filter((i) => i.type === "blob" && i.path.endsWith("/product.md")).map((i) => [i.path, i.sha])), [items]);

  useEffect(() => {
    let gone = false;
    const seen = restore();
    const queue = list.flatMap((s) => s.products.map((p) => p.product)).filter((p) => shas.get(p) && !seen[shas.get(p)!]);
    const found: Cache = {};
    const worker = async () => {
      for (let path = queue.shift(); path && !gone; path = queue.shift()) {
        try {
          const { text, sha } = await readFile(repo, path);
          found[sha] = extraSections(text.replace(/\r\n/g, "\n"), "") ?? [];
        } catch {
          // Немає мережі чи файлу: сторінку просто не видно в додаткових розділах до наступного оновлення.
        }
      }
    };
    if (queue.length)
      void Promise.all(Array.from({ length: 6 }, worker)).then(() => {
        if (gone) return;
        const all = { ...restore(), ...found };
        // Старі версії файлів більше не знадобляться: лишаємо останні.
        const next = Object.fromEntries(Object.entries(all).slice(-1000));
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Без сховища прочитаємо ще раз наступного запуску.
        }
        setKnown(next);
      });
    return () => void (gone = true);
  }, [repo, list, shas]);

  return useMemo(() => {
    const out = new Map<string, Guest[]>();
    for (const s of list)
      for (const page of s.products) {
        const doc = docs[page.product];
        const extra = doc ? extraSections(doc.text, s.slug) : (known[shas.get(page.product) ?? ""] ?? []);
        for (const slug of extra ?? []) if (slug !== s.slug) out.set(slug, [...(out.get(slug) ?? []), { page, home: s.slug }]);
      }
    return out;
  }, [list, docs, known, shas]);
}
