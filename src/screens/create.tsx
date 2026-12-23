import { useEffect, useRef, useState } from "react";
import { slugify } from "../content";
import { Icon } from "../ui";

/** Де саме в дереві зараз вписують адресу нового елемента. */
export type Create = { kind: "section" } | { kind: "page"; section: string } | { kind: "post"; section: string; page: string };

/** Літери одразу стають латинськими, а дефіс у кінці лишається, щоб можна було писати далі. */
const typed = (v: string) => {
  const s = slugify(v);
  return s && /[^\p{L}\p{N}'’ʼ]$/u.test(v) ? `${s}-` : s;
};

/**
 * Рядок нового елемента просто в дереві: вписують лише адресу.
 * Enter створює й відкриває, Esc скасовує, клік деінде створює без переходу (порожній рядок зникає).
 */
export function NewName({
  label,
  prefix = "",
  folder = false,
  problem,
  onDone,
}: {
  label: string;
  /** Номер допису: ставиться сам. */
  prefix?: string;
  folder?: boolean;
  /** Чому таку адресу взяти не можна. */
  problem?: (slug: string) => string;
  onDone: (slug: string | null, open: boolean) => void;
}) {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const slug = slugify(value);
  const bad = slug ? (problem?.(slug) ?? "") : "";

  useEffect(() => {
    const show = () => input.current?.scrollIntoView({ block: "nearest" });
    input.current?.focus();
    show();
    // Гілка могла щойно почати розгортатися: показуємо рядок ще раз, коли вона відкриється.
    const t = setTimeout(show, 380);
    return () => clearTimeout(t);
  }, []);

  const finish = (open: boolean, cancel = false) => {
    if (done.current) return;
    done.current = true;
    onDone(cancel || !slug || bad ? null : slug, open);
  };

  return (
    <div className="nav-new" data-folder={folder || undefined}>
      <div className="nav-new-row">
        {folder && <Icon name="folder" />}
        {prefix && <span>{prefix}</span>}
        <input
          ref={input}
          value={value}
          aria-label={label}
          aria-invalid={!!bad}
          placeholder="адреса"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setValue(typed(e.target.value))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") finish(false, true);
            if (e.key === "Enter" && slug && !bad) finish(true);
          }}
          onBlur={() => {
            // Перемкнулися в інше вікно: рядок чекає. Інакше даємо клікові дійти до цілі, перш ніж дерево зсунеться.
            if (document.hasFocus()) setTimeout(() => finish(false), 200);
          }}
        />
      </div>
      {bad && <p role="alert">{bad}</p>}
    </div>
  );
}
