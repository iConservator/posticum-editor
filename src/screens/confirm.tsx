import { useEffect, useRef } from "react";
import { isNew, problemOf, type Doc } from "../drafts";
import type { TreeItem } from "../github";
import { Icon } from "../ui";
import { autoMessage, filesLabel, short } from "./changes";

/** Перепитує перед публікацією з клавіатури: випадкове сполучення не має відправляти нічого на GitHub. */
export function ConfirmPublish({ files, message, items, onClose, onConfirm }: { files: Doc[]; message: string; items: TreeItem[]; onClose: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => void (dialog.current?.open || dialog.current?.showModal()), []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="confirm-title"
      onClose={onClose}
      onPointerDown={(e) => e.target === e.currentTarget && dialog.current?.close()}
    >
      <div className="p-6">
        <h2 id="confirm-title" className="text-xl font-semibold tracking-tight">Ви впевнені?</h2>
        <p className="mt-1 text-sm text-mute">На GitHub піде {filesLabel(files.length)} одним комітом, після чого сайт оновиться.</p>
        <ul className="card mt-4 max-h-64 divide-y divide-line overflow-y-auto">
          {files.map((f) => {
            const problem = problemOf(f, items);
            return (
              <li key={f.path} className="px-4 py-2.5 text-sm">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate" title={f.path}>{short(f.path)}</span>
                  <span className={`chip ${isNew(f) ? "chip-mark" : ""}`}>{isNew(f) ? "Новий" : "Змінено"}</span>
                </div>
                {problem && <p className="mt-1 text-mark">Сайт не збереться: {problem}</p>}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-mute">Повідомлення коміту</p>
        <p className="mt-0.5 text-sm break-words">{message.trim() || autoMessage(files)}</p>
        {/* Першою стоїть «Скасувати»: фокус дістається їй, і зайвий Enter нічого не публікує. */}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Скасувати</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              dialog.current?.close();
              onConfirm();
            }}
          >
            <Icon name="upload" /> Опублікувати
          </button>
        </div>
      </div>
    </dialog>
  );
}
