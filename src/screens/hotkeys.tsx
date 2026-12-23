import { useEffect, useRef, useState } from "react";
import { ACTIONS, comboOf, comboProblem, defaultOf, keysOf, resetBinds, setBind, useBinds, type Action } from "../hotkeys";
import { Icon } from "../ui";

export const Keys = ({ combo }: { combo: string }) =>
  keysOf(combo).map((k, i) => (
    <span key={i}>
      {i > 0 && "+"}
      <kbd>{k}</kbd>
    </span>
  ));

/** Вікно гарячих клавіш: натиснути на сполучення, потім на самі клавіші. */
export function HotkeysDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const binds = useBinds();
  const [edit, setEdit] = useState<Action | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => void (dialog.current?.open || dialog.current?.showModal()), []);

  useEffect(() => {
    if (!edit) return;
    const down = (e: KeyboardEvent) => {
      // Tab лишаємо для переходу, щоб із запису можна було вийти без миші.
      if (e.code === "Tab" && !e.ctrlKey && !e.altKey) return setEdit(null);
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") return setEdit(null);
      const combo = comboOf(e);
      if (!combo || e.repeat) return;
      if (combo === "Backspace" || combo === "Delete") setBind(edit, "");
      else {
        const why = comboProblem(e, combo, edit);
        if (why) return setProblem(why);
        setBind(edit, combo);
      }
      setEdit(null);
    };
    addEventListener("keydown", down, true);
    return () => removeEventListener("keydown", down, true);
  }, [edit]);

  const changed = ACTIONS.some((a) => binds[a.id] !== a.combo);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="hotkeys-title"
      onClose={onClose}
      onCancel={(e) => edit && e.preventDefault()}
      onPointerDown={(e) => e.target === e.currentTarget && dialog.current?.close()}
    >
      <div className="p-6">
        <div className="flex items-center gap-3">
          <h2 id="hotkeys-title" className="flex-1 text-xl font-semibold tracking-tight">Гарячі клавіші</h2>
          <button type="button" className="icon-button" aria-label="Закрити" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <p className="mt-1 text-sm text-mute">Натисніть на сполучення, щоб замінити його. Діють за будь-якої розкладки.</p>
        <ul className="mt-4">
          {ACTIONS.map((a) => {
            const on = edit === a.id;
            return (
              <li key={a.id} className="bind">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{a.name}</p>
                  <p className={`text-sm ${on && problem ? "text-mark" : "text-mute"}`} role={on ? "status" : undefined}>
                    {on ? problem || "Esc скасує, Backspace прибере бінд" : a.hint}
                  </p>
                </div>
                {binds[a.id] !== a.combo && !on && (
                  <button type="button" className="icon-button" title="Повернути стандартне" aria-label={`Повернути стандартне: ${a.name}`} onClick={() => {
                    const other = ACTIONS.find((x) => x.id !== a.id && binds[x.id] === defaultOf(a.id));
                    // Стандартне сполучення вже віддали іншій дії: там воно зникає.
                    if (other) setBind(other.id, "");
                    setBind(a.id, defaultOf(a.id));
                  }}>
                    <Icon name="refresh" className="icon-sm" />
                  </button>
                )}
                <button
                  type="button"
                  className="bind-keys"
                  aria-pressed={on}
                  aria-label={`${a.name}: ${keysOf(binds[a.id]).join("+") || "не призначено"}. Змінити`}
                  onBlur={() => setEdit((now) => (now === a.id ? null : now))}
                  onClick={() => {
                    setProblem("");
                    setEdit(on ? null : a.id);
                  }}
                >
                  {on ? "Натисніть клавіші…" : binds[a.id] ? <Keys combo={binds[a.id]} /> : <span className="text-mute">Не призначено</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn" disabled={!changed} onClick={resetBinds}>Скинути всі</button>
          <button type="button" className="btn btn-primary" onClick={() => dialog.current?.close()}>Готово</button>
        </div>
      </div>
    </dialog>
  );
}
