import { MEDIA, natural } from "@posticum/markup";
import type { TreeItem } from "./github";

/** Дерево вмісту репозиторію: ті самі правила, що й у збірці сайту (content/<розділ>/<сторінка>/<допис>.md). */
export type PostFile = { path: string; id: string };
export type ProductDir = { slug: string; dir: string; product: string; posts: PostFile[]; media: string[] };
export type Section = { slug: string; repoMd: string; products: ProductDir[] };

export const ROOT = "content";

export function sections(items: TreeItem[]): Section[] {
  const files = new Set(items.filter((i) => i.type === "blob").map((i) => i.path));
  const under = (dir: string) => [...files].filter((f) => f.startsWith(dir + "/") && !f.slice(dir.length + 1).includes("/"));
  const dirs = (dir: string) =>
    items
      .filter((i) => i.type === "tree" && i.path.startsWith(dir + "/") && !i.path.slice(dir.length + 1).includes("/"))
      .map((i) => i.path.slice(dir.length + 1))
      .filter((n) => !n.startsWith("_") && !n.startsWith("."));

  return dirs(ROOT)
    .filter((s) => files.has(`${ROOT}/${s}/repo.md`))
    .map((s) => ({
      slug: s,
      repoMd: `${ROOT}/${s}/repo.md`,
      products: dirs(`${ROOT}/${s}`)
        .filter((p) => files.has(`${ROOT}/${s}/${p}/product.md`))
        .map((p) => {
          const dir = `${ROOT}/${s}/${p}`;
          const own = under(dir);
          return {
            slug: p,
            dir,
            product: `${dir}/product.md`,
            posts: own
              .filter((f) => f.endsWith(".md") && !f.endsWith("/product.md") && !f.split("/").pop()!.startsWith("_"))
              .sort(natural)
              .map((f) => ({ path: f, id: f.split("/").pop()!.slice(0, -3) })),
            media: own.filter((f) => MEDIA.test(f)),
          };
        }),
    }));
}

/** Вступ на головній сайту (перша вкладка шкали), якщо він є. */
export const homePage = (items: TreeItem[]) => items.find((i) => i.type === "blob" && i.path === `${ROOT}/index.md`)?.path ?? null;

/** Файли самого сайту, які зручно правити з програми. Кожен може бути відсутнім. */
export function siteFiles(items: TreeItem[]) {
  const has = (p: string) => items.some((i) => i.type === "blob" && i.path === p);
  return {
    home: has(`${ROOT}/index.md`) ? `${ROOT}/index.md` : null,
    config: has("src/site.config.ts") ? "src/site.config.ts" : null,
    logo: items.find((i) => i.type === "blob" && /^public\/(logo|avatar)\.(png|jpe?g|webp|avif|svg)$/i.test(i.path))?.path ?? null,
  };
}

/* ---------- нові файли ---------- */

const LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu", я: "ia",
  ы: "y", э: "e", ё: "e", ъ: "",
};

/** Адреса з назви: українська латинкою, лише малі літери, цифри й дефіс. */
export const slugify = (title: string) =>
  [...title.toLowerCase()]
    .map((c) => LATIN[c] ?? c)
    .join("")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f'’ʼ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");

export const slugOk = (s: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

/** Наступний номер допису на сторінці: він задає порядок. */
export const nextNumber = (p: ProductDir) =>
  String(Math.max(0, ...p.posts.map((f) => Number(f.id.match(/^(\d+)-/)?.[1] ?? 0))) + 1).padStart(2, "0");

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// JSON-рядок є правильним рядком YAML: двокрапки й лапки в назві не зламають шапку.
const front = (lines: (string | false)[]) => `---\n${lines.filter(Boolean).join("\n")}\n---\n`;

export const newSection = (title: string, order: number) => front([`title: ${JSON.stringify(title)}`, `order: ${order}`]);
export const newPage = (title: string, summary: string, draft: boolean) =>
  front([
    `title: ${JSON.stringify(title)}`,
    `summary: ${JSON.stringify(summary)}`,
    `date: ${today()}`,
    `cover: ""`,
    `role: ""`,
    "status: active",
    "links: {}",
    "related: []",
    draft && "draft: true",
  ]);
export const newPost = (title: string, draft: boolean) => front([`title: ${JSON.stringify(title)}`, `date: ${today()}`, draft && "draft: true"]) + "\n";
