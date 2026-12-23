import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";
import type { User } from "./github";
import logo from "./assets/logo.png";
import { HotkeysDialog } from "./screens/hotkeys";

/* ---------- іконки (лінійні, 24×24, колір від тексту) ---------- */

const paths = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  people: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm13 9v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8",
  folder: "M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z",
  page: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
  text: "M4 6h16M4 12h16M4 18h10",
  photo: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm0 11 5-5 4 4 2-2 6 6M15.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  chevron: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  back: "M15 18l-6-6 6-6",
  plus: "M12 5v14M5 12h14",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
  out: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3",
  external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  lock: "M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zm2 0V8a4 4 0 0 1 8 0v3",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.6 5.5 3.6 9s-1.1 6.5-3.6 9c-2.5-2.5-3.6-5.5-3.6-9S9.5 5.5 12 3z",
  key: "M15 9a3 3 0 1 1-3-3 3 3 0 0 1 3 3zm-3 3v9m0-4h3m-3 2h2",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  check: "M5 12.5 10 17l9-10",
  close: "M6 6l12 12M18 6 6 18",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2",
  keyboard: "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M8 14h8",
  focus: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "icon" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path d={paths[name]} />
    </svg>
  );
}

/* ---------- скелетон ---------- */

export const Skeleton = ({ className = "" }: { className?: string }) => <span aria-hidden className={`skeleton ${className}`} />;

/* ---------- версія програми ---------- */

let version: Promise<string> | null = null;
export function useVersion() {
  const [v, setV] = useState("");
  useEffect(() => {
    version ??= getVersion().catch(() => "");
    version.then(setV);
  }, []);
  return v;
}

/* ---------- аватар ---------- */

export function Avatar({ user, size = 32 }: { user: Pick<User, "login" | "avatar_url"> | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!user) return <Skeleton className="rounded-full" />;
  if (failed || !user.avatar_url)
    return (
      <span className="avatar grid place-items-center bg-fill text-xs font-semibold text-mute" style={{ width: size, height: size }}>
        {user.login.slice(0, 2).toUpperCase()}
      </span>
    );
  return (
    <img
      src={`${user.avatar_url}${user.avatar_url.includes("?") ? "&" : "?"}s=${size * 2}`}
      alt=""
      width={size}
      height={size}
      className="avatar"
      onError={() => setFailed(true)}
    />
  );
}

/* ---------- профіль у правому куті ---------- */

/** Аватар-кнопка з меню: хто увійшов, посилання на GitHub, гарячі клавіші, версія та вихід. */
export function ProfileMenu({ user, login, installUrl, onSignOut }: { user: User | null; login: string; installUrl: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [keys, setKeys] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const v = useVersion();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("pointerdown", away);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", esc);
    };
  }, [open]);

  const shown = user ?? { login, avatar_url: "", name: null, html_url: `https://github.com/${login}` };
  const go = (url: string) => {
    setOpen(false);
    void openUrl(url);
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="profile-button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={shown.name ?? shown.login}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar user={user ?? { login, avatar_url: "" }} size={28} />
        <Icon name="down" className="icon-sm text-mute" />
      </button>
      {open && (
        <div role="menu" className="menu">
          <div className="flex items-center gap-3 px-3 pt-3 pb-3">
            <Avatar user={shown} size={40} />
            <div className="min-w-0">
              <p className="truncate font-medium">{shown.name ?? shown.login}</p>
              <p className="truncate text-sm text-mute">@{shown.login}</p>
            </div>
          </div>
          <div className="menu-line" />
          <button type="button" role="menuitem" className="menu-item" onClick={() => go(shown.html_url)}>
            <Icon name="external" /> Профіль на GitHub
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={() => go(installUrl)}>
            <Icon name="key" /> Доступ програми до репозиторіїв
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false);
              setKeys(true);
            }}
          >
            <Icon name="keyboard" /> Гарячі клавіші
          </button>
          <div className="menu-line" />
          <button
            type="button"
            role="menuitem"
            className="menu-item menu-danger"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            <Icon name="out" /> Вийти з профілю
          </button>
          <p className="px-3 pt-1 pb-2.5 text-xs text-mute">Posticum Editor {v && `v${v}`}</p>
        </div>
      )}
      {keys && <HotkeysDialog onClose={() => setKeys(false)} />}
    </div>
  );
}

/* ---------- верхня смуга ---------- */

/** Знак і назва програми. З onClick стає кнопкою повернення на головну. */
export function Brand({ onClick }: { onClick?: () => void }) {
  const inner = (
    <>
      <img src={logo} alt="" width={26} height={26} className="brand-logo" draggable={false} />
      <span>Posticum</span>
    </>
  );
  return onClick ? (
    <button type="button" className="brand brand-link" onClick={onClick} title="До списку вікі">
      {inner}
    </button>
  ) : (
    <span className="brand">{inner}</span>
  );
}

/** Смуга згори, коли щось вантажиться. */
export const Progress = ({ on }: { on: boolean }) => (on ? <div aria-hidden className="progress" /> : null);

export function ago(iso: string | null) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const f = new Intl.RelativeTimeFormat("uk", { numeric: "auto" });
  if (s < 3600) return f.format(-Math.max(1, Math.round(s / 60)), "minute");
  if (s < 86400) return f.format(-Math.round(s / 3600), "hour");
  if (s < 86400 * 30) return f.format(-Math.round(s / 86400), "day");
  return new Date(iso).toLocaleDateString("uk", { day: "numeric", month: "long", year: "numeric" });
}
