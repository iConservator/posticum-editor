import { useCallback, useEffect, useRef, useState } from "react";
import { readBytes, type Repo } from "./github";

type Item = { src: string; width: number; height: number };
const PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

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
            const blob = new Blob([bytes]);
            const bitmap = await createImageBitmap(blob).catch(() => null);
            cache.current.set(path, { src: URL.createObjectURL(blob), width: bitmap?.width ?? 0, height: bitmap?.height ?? 0 });
            bitmap?.close();
          })
          .catch(() => cache.current.set(path, "error"))
          .finally(() => setVersion((v) => v + 1));
      }
      return { src: PLACEHOLDER, width: 0, height: 0 };
    },
    [repo],
  );

  // version змінюється, коли довантажилося фото: перегляд перемальовується.
  return { get, version };
}
