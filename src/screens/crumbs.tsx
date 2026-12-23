import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui";

export type Step = { key: string; label: string; items: { key: string; label: string; dirty?: boolean; open: () => void }[] };

/** Шлях у хедері. Кожна його частина відкриває список сусідів, тож до будь-якої вкладки можна перейти звідси. */
export function Crumbs({ steps }: { steps: Step[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    if (open === null) return;
    root.current?.querySelector<HTMLElement>('.crumb-menu [aria-current="true"]')?.focus();
    const away = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => {
      const list = [...(root.current?.querySelectorAll<HTMLElement>(".crumb-menu button") ?? [])];
      if (e.key === "Escape") {
        root.current?.querySelectorAll<HTMLElement>(".crumb")[open]?.focus();
        setOpen(null);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const at = list.indexOf(document.activeElement as HTMLElement);
        list[(at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + list.length) % list.length]?.focus();
      }
    };
    addEventListener("pointerdown", away);
    addEventListener("focusin", away);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("focusin", away);
      removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <nav ref={root} className="crumbs" aria-label="Де ви зараз">
      {steps.map((s, i) => (
        <div key={i} className="crumb-part">
          <span className="text-line">/</span>
          <button
            type="button"
            className="crumb"
            aria-haspopup="menu"
            aria-expanded={open === i}
            aria-current={i === steps.length - 1 ? "page" : undefined}
            onClick={() => setOpen(open === i ? null : i)}
          >
            <span className="truncate">{s.label}</span>
            <Icon name="down" className="icon-xs" />
          </button>
          {open === i && (
            <div role="menu" className="menu crumb-menu">
              {s.items.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  aria-current={x.key === s.key}
                  onClick={() => {
                    setOpen(null);
                    x.open();
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{x.label}</span>
                  {x.dirty && <span className="dot" title="Не опубліковано" />}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}
