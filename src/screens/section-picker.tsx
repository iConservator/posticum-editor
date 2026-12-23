import type { Section } from "../content";
import { extraSections, withSections } from "../sections";
import { Icon } from "../ui";

/** Рядок над описом сторінки: у яких розділах сайт показує її картку. */
export function SectionPicker({ home, list, text, onText }: { home: string; list: Section[]; text: string; onText?: (text: string) => void }) {
  const extra = extraSections(text, home);
  if (!extra) return null;
  const others = list.map((s) => s.slug).filter((s) => s !== home);
  // Розділ могли перейменувати чи видалити: показуємо, щоб назву можна було прибрати.
  const lost = extra.filter((s) => !others.includes(s));
  if (!others.length && !lost.length) return null;
  const toggle = (slug: string) => onText?.(withSections(text, extra.includes(slug) ? extra.filter((x) => x !== slug) : [...extra, slug]));

  return (
    <div className="picker" role="group" aria-label="Розділи, де показується сторінка">
      <span className="text-sm text-mute">Показувати в розділах</span>
      <span className="pick" data-home title="Тут лежить папка сторінки. Від цього розділу залежить її адреса.">
        <Icon name="folder" className="icon-xs" /> {home}
      </span>
      {others.map((s) => (
        <button key={s} type="button" className="pick" aria-pressed={extra.includes(s)} disabled={!onText} onClick={() => toggle(s)}>
          <Icon name={extra.includes(s) ? "check" : "plus"} className="icon-xs" /> {s}
        </button>
      ))}
      {lost.map((s) => (
        <button key={s} type="button" className="pick pick-lost" disabled={!onText} title="Такого розділу немає. Натисніть, щоб прибрати." onClick={() => toggle(s)}>
          <Icon name="close" className="icon-xs" /> {s}
        </button>
      ))}
    </div>
  );
}
