import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Гарячі клавіші програми. Нова дія: рядок в ACTIONS і useHotkey(id, …) там, де вона виконується.
 * Клавіша запам'ятовується за місцем на клавіатурі (code), тож бінд працює за будь-якої розкладки.
 */
export const ACTIONS = [
  { id: "focus", name: "Режим фокусу", hint: "Перегляд гортається за текстом і показує місце курсора", combo: "Ctrl+Shift+KeyF" },
  { id: "changes", name: "Перейти до змін", hint: "Список неопублікованих файлів і повідомлення коміту", combo: "Ctrl+Shift+KeyK" },
  { id: "publish", name: "Опублікувати", hint: "Спершу покаже файли й перепитає", combo: "Ctrl+KeyS" },
] as const;

export type Action = (typeof ACTIONS)[number]["id"];
/** Порожній рядок: дію залишено без клавіш. */
type Binds = Record<Action, string>;

const KEY = "posticum:hotkeys";
const DEFAULTS = Object.fromEntries(ACTIONS.map((a) => [a.id, a.combo])) as Binds;

function load(): Binds {
  try {
    const own = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(ACTIONS.map((a) => [a.id, typeof own?.[a.id] === "string" ? own[a.id] : a.combo])) as Binds;
  } catch {
    return DEFAULTS;
  }
}

let binds = load();
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

function save(next: Binds) {
  binds = next;
  // Зберігаємо лише змінене: якщо стандартне сполучення колись оновиться, воно прийде саме.
  const own = Object.fromEntries(Object.entries(next).filter(([id, c]) => c !== DEFAULTS[id as Action]));
  try {
    if (Object.keys(own).length) localStorage.setItem(KEY, JSON.stringify(own));
    else localStorage.removeItem(KEY);
  } catch {
    // Сховище недоступне: бінди діють до закриття програми.
  }
  listeners.forEach((f) => f());
}

export const useBinds = () => useSyncExternalStore(subscribe, () => binds);
export const setBind = (id: Action, combo: string) => save({ ...binds, [id]: combo });
export const resetBinds = () => save(DEFAULTS);
export const defaultOf = (id: Action) => DEFAULTS[id];

/* ---------- сполучення ---------- */

const MODS = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$|^(CapsLock|NumLock|ScrollLock|Fn|AltGraph)$/;
const altGr = (e: KeyboardEvent) => e.getModifierState("AltGraph");

/** Сполучення з натискання або null, доки тримають самі модифікатори. */
export function comboOf(e: KeyboardEvent): string | null {
  if (!e.code || MODS.test(e.code)) return null;
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Meta", e.code].filter(Boolean).join("+");
}

/** Сполучення, якими правлять текст: забрати їх означало б зламати редактор. */
const TAKEN = /^Ctrl\+(?:Shift\+)?(?:Key[ACVXYZ]|Backspace|Delete|Home|End|Arrow\w+)$/;

/** Чому сполучення не підходить, або порожній рядок. */
export function comboProblem(e: KeyboardEvent, combo: string, id: Action): string {
  if (altGr(e)) return "AltGr потрібен для літер, зокрема «ґ». Візьміть Ctrl або лівий Alt.";
  if (!/^(Ctrl|Alt|Meta)\+/.test(combo) && !/^(Shift\+)?F\d+$/.test(combo)) return "Додайте Ctrl чи Alt або візьміть клавішу F1–F12.";
  if (TAKEN.test(combo)) return "Це сполучення потрібне для роботи з текстом.";
  if (combo === "Alt+F4") return "Це сполучення закриває вікно.";
  const other = ACTIONS.find((a) => a.id !== id && binds[a.id] === combo);
  return other ? `Уже зайнято дією «${other.name}».` : "";
}

const NAMES: Record<string, string> = {
  Meta: "Win", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Space: "Пробіл", Escape: "Esc",
  Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Backquote: "`", Backslash: "\\", Comma: ",", Period: ".", Slash: "/",
};
/** Підписи клавіш для показу: ["Ctrl", "Shift", "F"]. */
export const keysOf = (combo: string) =>
  combo ? combo.split("+").map((k) => NAMES[k] ?? k.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ")) : [];
/** Те саме в дужках для підказки на кнопці. */
export const inTitle = (combo: string) => (combo ? ` (${keysOf(combo).join("+")})` : "");

/* ---------- виконання ---------- */

/** Виконує дію за її сполученням. Поки відкрито діалог, зокрема вибір клавіш, дії мовчать. */
export function useHotkey(id: Action, run: () => void, on = true) {
  const latest = useRef(run);
  useEffect(() => void (latest.current = run));
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      if (e.isComposing || altGr(e) || !binds[id] || comboOf(e) !== binds[id]) return;
      // Забираємо клавіші й тоді, коли дія мовчить: інакше Ctrl+S відкрив би збереження сторінки.
      e.preventDefault();
      if (!e.repeat && !document.querySelector("dialog[open]")) latest.current();
    };
    addEventListener("keydown", down);
    return () => removeEventListener("keydown", down);
  }, [id, on]);
}
