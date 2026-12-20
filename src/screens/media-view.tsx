import { useRef, useState } from "react";
import type { TreeItem } from "../github";
import type { useMedia } from "../media";
import { Icon, Skeleton } from "../ui";
import type { View } from "./workspace";

const VIDEO = /\.(mp4|webm)$/i;

/** Фото сторінки (або логотип сайту): сітка мініатюр, завантаження кнопкою чи перетягуванням. */
export function MediaView({
  view,
  media,
  items,
  busy,
  note,
  onUpload,
}: {
  view: Extract<View, { kind: "media" }>;
  media: ReturnType<typeof useMedia>;
  items: TreeItem[];
  busy: boolean;
  note: { text: string; bad?: boolean } | null;
  onUpload: (dir: string, files: File[], replace?: { path: string; sha: string }) => Promise<string[]>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState("");
  const logo = view.single ? view.files[0] : undefined;
  const logoSha = logo && items.find((i) => i.path === logo)?.sha;

  const send = (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    if (view.single) {
      const f = images[0];
      const ext = f.name.split(".").pop()?.toLowerCase() || "png";
      // Логотип завжди з'являється як public/logo.<розширення>; той самий файл замінюється.
      const same = logo && logo.endsWith(`.${ext}`);
      return onUpload("public", [new File([f], `logo.${ext}`, { type: f.type })], same && logoSha ? { path: logo, sha: logoSha } : undefined);
    }
    return onUpload(view.dir, images);
  };

  const copy = async (name: string) => {
    await navigator.clipboard.writeText(name).catch(() => {});
    setCopied(name);
    setTimeout(() => setCopied((c) => (c === name ? "" : c)), 1500);
  };

  return (
    <div
      className="h-full overflow-y-auto"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void send([...e.dataTransfer.files]);
      }}
    >
      <div className="mx-auto max-w-5xl px-8 pt-8 pb-16">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{view.title}</h1>
            <p className="mt-1 text-sm text-mute">
              {view.single
                ? "Файл public/logo.*: показується в шапці головної та на картинці прев'ю. Без нього видно ініціали назви."
                : `Папка ${view.dir.replace(/^content\//, "")}. У тексті фото вказується назвою файлу окремим рядком.`}
            </p>
          </div>
          <button type="button" className="btn btn-primary ml-auto" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="upload" /> {busy ? "Завантажую…" : view.single ? (logo ? "Замінити логотип" : "Завантажити логотип") : "Додати фото"}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple={!view.single}
            hidden
            onChange={(e) => {
              void send([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </div>
        {note && <p className={`note mt-5 ${note.bad ? "note-bad" : "note-ok"}`} role="status">{note.text}</p>}

        <div className="drop mt-6" data-over={over || undefined}>
          {view.files.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-center text-mute">
              <Icon name="photo" className="icon-lg" />
              <p className="font-medium text-ink">{view.single ? "Логотипу ще немає" : "Фото ще немає"}</p>
              <p className="text-sm">Перетягніть файли сюди або натисніть «{view.single ? "Завантажити логотип" : "Додати фото"}».</p>
            </div>
          ) : (
            <ul className={view.single ? "grid max-w-xs" : "media-grid"}>
              {view.files.map((path, i) => {
                const name = path.split("/").pop()!;
                const state = VIDEO.test(path) ? "video" : media.peek(path);
                return (
                  <li key={path} className="media-tile rise" style={{ "--i": i } as React.CSSProperties}>
                    <div className="media-frame">
                      {state === "loading" ? (
                        <Skeleton className="absolute inset-0" />
                      ) : state === "error" ? (
                        <span className="m-auto text-sm text-mark">Не відкрилося</span>
                      ) : state === "video" ? (
                        <span className="m-auto text-sm text-mute">Відео</span>
                      ) : (
                        <img src={state.src} alt="" className="fade-in" />
                      )}
                    </div>
                    <div className="flex items-center gap-2 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
                      {typeof state === "object" && state.width > 0 && (
                        <span className="text-xs text-mute tabular-nums">{state.width}×{state.height}</span>
                      )}
                      {!view.single && (
                        <button type="button" className="icon-button" title="Скопіювати назву для тексту" onClick={() => void copy(name)}>
                          <Icon name={copied === name ? "check" : "text"} className="icon-sm" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
