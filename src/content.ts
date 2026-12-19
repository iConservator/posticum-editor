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
