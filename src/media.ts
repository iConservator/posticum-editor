import { useCallback, useEffect, useRef, useState } from "react";
import { readBytes, type Repo } from "./github";

type Item = { src: string; width: number; height: number };
const PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

/** Тип файлу за розширенням: без нього вебвікно не показує SVG, а AVIF і WebP можуть не розпізнатися. */
const TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
};
const typeOf = (path: string) => TYPES[path.split(".").pop()?.toLowerCase() ?? ""] ?? "";

/** Розміри фото. SVG не розбирається через createImageBitmap, тому його міряє звичайний <img>. */
async function sizeOf(blob: Blob, src: string) {
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (bitmap) {
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  }
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => {});
  return { width: img.naturalWidth, height: img.naturalHeight };
}

/**
 * Фото з репозиторію для перегляду: завантажуються через API (працює й для приватних), живуть у пам'яті як blob:.
 * get() повертає фото одразу, якщо воно вже є, інакше заглушку й починає завантаження.
 */
export function useMedia(repo: Repo) {
  const cache = useRef(new Map<string, Item | "loading" | "error">());
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const c = cache.current;
    return () => {
      for (const v of c.values()) if (typeof v === "object") URL.revokeObjectURL(v.src);
      c.clear();
    };
  }, [repo.full_name]);

  const get = useCallback(
    (path: string): Item => {
      const hit = cache.current.get(path);
      if (typeof hit === "object") return hit;
      if (hit === "error") throw new Error(`Не знайдено файл «${path.split("/").pop()}»`);
      if (!hit) {
        cache.current.set(path, "loading");
        readBytes(repo, path)
          .then(async (bytes) => {
            const blob = new Blob([bytes], { type: typeOf(path) });
            const src = URL.createObjectURL(blob);
            cache.current.set(path, { src, ...(await sizeOf(blob, src)) });
          })
          .catch(() => cache.current.set(path, "error"))
          .finally(() => setVersion((v) => v + 1));
      }
      return { src: PLACEHOLDER, width: 0, height: 0 };
    },
    [repo],
  );

  /** Файл замінено або додано: наступний get() завантажить свіжу версію. */
  const forget = useCallback((path: string) => {
    const hit = cache.current.get(path);
    if (typeof hit === "object") URL.revokeObjectURL(hit.src);
    cache.current.delete(path);
    setVersion((v) => v + 1);
  }, []);

  /** Стан без помилки: для мініатюр, де відсутній файл не має ламати весь список. */
  const peek = useCallback(
    (path: string): Item | "loading" | "error" => {
      try {
        const it = get(path);
        return it.src === PLACEHOLDER ? "loading" : it;
      } catch {
        return "error";
      }
    },
    [get],
  );

  // version змінюється, коли довантажилося фото: перегляд перемальовується.
  return { get, peek, forget, version };
}
