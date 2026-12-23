import { frontMatter, parseBody, type Block, type Post, type Source } from "@posticum/markup";
import { marked } from "marked";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * Режим фокусу: перегляд гортається за текстом і підсвічує місце курсора або виділене.
 * Відповідність рахується тут, без змін у розмітці: рядки діляться на ті самі блоки, що й у parseBody,
 * а далі кожен блок і кожен абзац усередині нього зіставляється зі своїм елементом перегляду.
 */
type Span = { from: number; to: number };
type Segment = Span & { photos: Span[]; body: Span };
type Anchor = Span & { el: HTMLElement; text: boolean; front?: boolean };

/* ---------- текст → блоки ---------- */

const MAYBE_MEDIA = /^(?:!\[|https?:)|\.\w+\s*(?:\||$)/;

/** Межі блоків у тексті в тому ж порядку, у якому їх повертає parseBody. */
export function segments(from: Source, source: string, start: number, end: number): Segment[] {
  const out: (Segment & { kind: string })[] = [];
  const add = (kind: string, a: number, b: number, body: Span = { from: a, to: b }) => out.push({ kind, from: a, to: b, photos: [], body });
  let buffer = null as Span | null;
  let fence = "";
  let flow = -1;
  let box: { from: number; body: number; depth: number } | null = null;
  const flush = () => {
    if (buffer) add("text", buffer.from, buffer.to);
    buffer = null;
  };

  let at = start;
  for (const raw of source.slice(start, end).split("\n")) {
    const a = at;
    const b = a + raw.length;
    at = b + 1;
    const line = raw.trim();
    if (box) {
      if (/^:::\s*\w/.test(line)) box.depth++;
      else if (line === ":::" && --box.depth === 0) {
        add("box", box.from, b, { from: box.body, to: Math.max(box.body, a - 1) });
        box = null;
      }
      continue;
    }
    if (flow >= 0) {
      if (line === "```") {
        add("flow", flow, b);
        flow = -1;
      }
      continue;
    }
    const open = !fence && /^:::\s*[a-z]+/i.test(line);
    if (open || (!fence && line === "```flow")) {
      flush();
      if (open) box = { from: a, body: Math.min(at, end), depth: 1 };
      else flow = a;
      continue;
    }
    if (fence) {
      if (line === fence) fence = "";
    } else if (/^(```|~~~)/.test(line)) fence = line.slice(0, 3);
    else if (MAYBE_MEDIA.test(line)) {
      const kind = parseBody(from, line)[0]?.type;
      if (kind && kind !== "text") {
        flush();
        const last = out.at(-1);
        if (kind === "images" && last?.kind === "images") {
          last.to = b;
          last.photos.push({ from: a, to: b });
        } else {
          add(kind, a, b);
          out.at(-1)!.photos.push({ from: a, to: b });
        }
        continue;
      }
    }
    if (line) buffer = { from: buffer?.from ?? a, to: b };
  }
  if (flow >= 0) add("flow", flow, end);
  if (box) add("box", box.from, end, { from: box.body, to: end });
  flush();
  return out;
}

/* ---------- блоки → елементи перегляду ---------- */

const childrenOf = (el: Element | null | undefined) => [...(el?.children ?? [])].filter((c) => c.tagName !== "DIALOG") as HTMLElement[];

function textAnchors(source: string, seg: Segment, prose: HTMLElement): Anchor[] {
  const whole = [{ from: seg.from, to: seg.to, el: prose, text: true }];
  const els = childrenOf(prose);
  const out: Anchor[] = [];
  const src = source.slice(seg.from, seg.to);
  let at = 0;
  let i = 0;
  const box = document.createElement("template");
  for (const token of marked.lexer(src)) {
    const found = src.indexOf(token.raw, at);
    const a = found < 0 ? at : found;
    at = a + token.raw.length;
    box.innerHTML = marked.parser([token]);
    const own = els.slice(i, (i += box.content.childElementCount));
    const lead = token.raw.length - token.raw.trimStart().length;
    if (own.length === 1) out.push({ from: seg.from + a + (token.type === "code" ? 0 : lead), to: seg.from + a + token.raw.trimEnd().length, el: own[0], text: true });
  }
  // Незакритий HTML міг змінити вкладеність: тоді надійний лише весь блок.
  return i === els.length && out.length ? out : whole;
}

function blockAnchors(from: Source, source: string, segs: Segment[], blocks: Block[], els: HTMLElement[]): Anchor[] {
  if (segs.length !== blocks.length || els.length !== blocks.length) return [];
  return blocks.flatMap((b, i): Anchor[] => {
    const seg = segs[i];
    const el = els[i];
    if (b.type === "text") return textAnchors(source, seg, el);
    if (b.type === "images") {
      const figures = childrenOf(el);
      if (figures.length === seg.photos.length) return figures.map((f, n) => ({ ...seg.photos[n], el: f, text: false }));
    }
    if (b.type === "embed") {
      const title = el.querySelector<HTMLElement>(":scope > .embed-title");
      const parts = childrenOf(el).filter((c) => c !== title);
      const inner = parts.map((c, n) => (b.blocks[n]?.type === "link" ? c : (c.firstElementChild as HTMLElement)));
      const deep = blockAnchors(from, source, segments(from, source, seg.body.from, seg.body.to), b.blocks, inner);
      if (deep.length) return [...(title ? [{ from: seg.from, to: seg.body.from - 1, el: title, text: true }] : []), ...deep];
    }
    return [{ from: seg.from, to: seg.to, el, text: false }];
  });
}

function anchorsOf(from: Source, source: string, post: Post, article: HTMLElement): Anchor[] {
  const { data, content } = frontMatter(source);
  let start = source.length - content.length;
  const heading = article.querySelector<HTMLElement>("h2[data-part]");
  const list = childrenOf(article.querySelector(":scope > .space-y-8"));
  const out: Anchor[] = [];
  const front = (field: string, el: HTMLElement | null | undefined, text = true) => {
    const m = source.slice(0, start).match(new RegExp(`^${field}:.*$`, "m"));
    if (m && el) out.push({ from: m.index!, to: m.index! + m[0].length, el, text, front: true });
  };
  front("title", heading);
  front("date", article.querySelector<HTMLElement>("[data-part=date]"));
  front("draft", article.querySelector<HTMLElement>("[data-part=draft]"));
  if (post.cover) front("cover", list[0], false);
  const own = content.match(/^\s*#\s+(.+)\r?\n?/);
  if (own && !data.title) {
    if (heading) out.push({ from: start, to: start + own[0].trimEnd().length, el: heading, text: true, front: true });
    start += own[0].length;
  }
  const skip = post.cover ? 1 : 0;
  return [...out, ...blockAnchors(from, source, segments(from, source, start, source.length), post.blocks.slice(skip), list.slice(skip))];
}

/* ---------- літери перегляду → місця в тексті ---------- */

const WORD = /[\p{L}\p{N}_'’ʼ-]/u;
type Letters = { text: string; pos: Int32Array; nodes: { node: Text; at: number }[] };

/** Для кожної літери елемента знаходить її місце в тексті, оминаючи знаки Markdown. */
function letters(source: string, a: Anchor): Letters {
  const nodes: Letters["nodes"] = [];
  let text = "";
  const walk = document.createTreeWalker(a.el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    nodes.push({ node: walk.currentNode as Text, at: text.length });
    text += (walk.currentNode as Text).data;
  }
  const raw = source.slice(a.from, a.to);
  // Те, чого в перегляді немає: адреси посилань, теги, маркери списків.
  const hidden = new Uint8Array(raw.length);
  const code = a.el.tagName === "PRE";
  const rules = code
    ? [/^(?:```|~~~).*$/gm]
    : [/\]\([^)\n]*\)/g, /<(?!https?:)\/?[a-z][^>\n]*>/gi, /^[ \t]*(?:>[ \t]?)*(?:(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/gm, /^#{1,6}[ \t]+/gm];
  for (const r of rules) for (const m of raw.matchAll(r)) hidden.fill(1, m.index, m.index + m[0].length);

  const pos = new Int32Array(text.length).fill(-1);
  let p = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    const space = /\s/.test(c);
    while (p < raw.length && hidden[p]) p++;
    if (space) {
      if (/\s/.test(raw[p] ?? "")) pos[k] = a.from + p++;
      continue;
    }
    let q = p;
    let size = 1;
    let ok = false;
    for (; q < raw.length; q++) {
      if (hidden[q]) continue;
      const entity = raw[q] === "&" && !code ? raw.slice(q, q + 12).match(/^&#?\w+;/) : null;
      if (entity) size = entity[0].length;
      ok = !!entity || raw[q] === c;
      // Перестрибувати можна лише знаки розмітки, а не слова.
      if (ok || /[\p{L}\p{N}]/u.test(raw[q])) break;
    }
    if (!ok) {
      const next = text.slice(k, k + 6);
      q = next.length > 3 ? raw.indexOf(next, p) : -1;
      if (q < 0) continue;
    }
    pos[k] = a.from + q;
    p = q + size;
  }
  return { text, pos, nodes };
}

function rangeOf(l: Letters, first: number, last: number): Range {
  const spot = (i: number) => l.nodes.findLast((n) => n.at <= i)!;
  const a = spot(first);
  const b = spot(last);
  const r = document.createRange();
  r.setStart(a.node, first - a.at);
  r.setEnd(b.node, last - b.at + 1);
  return r;
}

/* ---------- підсвічування ---------- */

const NAME = "posticum-focus";
const canPaint = () => typeof Highlight !== "undefined" && !!CSS.highlights;

function clear(root: Element | null) {
  root?.querySelectorAll("[data-at]").forEach((e) => e.removeAttribute("data-at"));
  if (canPaint()) CSS.highlights.delete(NAME);
}

/** Підсвічує місце курсора чи виділення й повертає його межі на екрані. */
function paint(source: string, anchors: Anchor[], start: number, end: number): DOMRect | null {
  const ranges: Range[] = [];
  let shown: Element | Range | null = null;
  if (start === end) {
    const a = anchors.find((x) => x.from <= start && start < x.to) ?? anchors.find((x) => x.to === start);
    if (!a) return null;
    let el: Element = a.el;
    if (a.text) {
      const l = letters(source, a);
      let k = l.pos.findLastIndex((p) => p >= 0 && p <= start);
      // Курсор одразу після слова теж належить цьому слову.
      if (k >= 0 && !(l.pos[k] === start && WORD.test(l.text[k])) && l.pos[k] === start) k = Math.max(0, k - 1);
      if (k >= 0) {
        const leaf = l.nodes.findLast((n) => n.at <= k)!.node.parentElement?.closest("li, tr, p, pre, blockquote, h1, h2, h3, h4, h5, h6");
        if (leaf && a.el.contains(leaf)) el = leaf;
        if (WORD.test(l.text[k]) && start - l.pos[k] <= 1) {
          let from = k;
          let to = k;
          while (from > 0 && WORD.test(l.text[from - 1])) from--;
          while (to < l.text.length - 1 && WORD.test(l.text[to + 1])) to++;
          ranges.push(rangeOf(l, from, to));
        }
      }
    }
    el.setAttribute("data-at", a.text ? "text" : "media");
    shown = ranges[0] ?? el;
  } else {
    for (const a of anchors) {
      if (a.to <= start || a.from >= end) continue;
      const l = letters(source, a);
      const inside = (p: number) => p >= start && p < end;
      const first = l.pos.findIndex(inside);
      if (first >= 0) ranges.push(rangeOf(l, first, l.pos.findLastIndex(inside)));
      // Фото, схеми й відео не мають тексту: їх обводимо повністю.
      if (!a.text || !canPaint()) a.el.setAttribute("data-at", a.text ? "text" : "media");
      shown ??= first >= 0 ? ranges.at(-1)! : a.text ? null : a.el;
    }
  }
  if (ranges.length && canPaint()) CSS.highlights.set(NAME, new Highlight(...ranges));
  return shown?.getBoundingClientRect() ?? null;
}

/* ---------- спільне гортання ---------- */

/** Копія поля тексту поза екраном: textarea не каже, на якій висоті стоїть рядок із переносами. */
function measure(area: HTMLTextAreaElement, source: string, anchors: Anchor[]): { top: number; bottom: number }[] {
  const css = getComputedStyle(area);
  const mirror = document.createElement("div");
  mirror.setAttribute("aria-hidden", "true");
  Object.assign(mirror.style, {
    position: "fixed", top: "0", left: "-99999px", visibility: "hidden", boxSizing: "border-box", width: `${area.clientWidth}px`,
    padding: css.padding, font: css.font, letterSpacing: css.letterSpacing, tabSize: css.tabSize, whiteSpace: "pre-wrap", overflowWrap: "break-word",
  });
  const text = document.createTextNode(source);
  mirror.append(text);
  document.body.append(mirror);
  const zero = mirror.getBoundingClientRect().top;
  const r = document.createRange();
  const rect = (i: number) => {
    const at = Math.max(0, Math.min(i, source.length - 1));
    r.setStart(text, at);
    r.setEnd(text, Math.min(at + 1, source.length));
    return r.getBoundingClientRect();
  };
  const out = anchors.map((a) => ({ top: rect(a.from).top - zero, bottom: rect(a.to - 1).bottom - zero }));
  mirror.remove();
  return out;
}

const KEY = "posticum:focus";

/** Чи ввімкнено режим: вибір зберігається між файлами й запусками. */
export function useFocusMode() {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) === "1");
  const toggle = useCallback(() => {
    setOn(!on);
    try {
      localStorage.setItem(KEY, on ? "0" : "1");
    } catch {
      // Сховище недоступне: режим діє до переходу на інший файл.
    }
  }, [on]);
  return [on, toggle] as const;
}

export function useFocusSync(
  on: boolean,
  area: RefObject<HTMLTextAreaElement | null>,
  pane: RefObject<HTMLElement | null>,
  source: string,
  parsed: { post: Post | null; from: Source } | null,
) {
  const state = useRef({ source: "", anchors: [] as Anchor[], lines: null as ReturnType<typeof measure> | null });
  /** Доки в текст не поставили курсор, підсвічувати нічого. */
  const touched = useRef(false);

  const sync = useCallback(() => {
    const a = area.current;
    const v = pane.current;
    const s = state.current;
    const room = a ? a.scrollHeight - a.clientHeight : 0;
    if (!a || !v || room <= 0 || !s.anchors.length) return;
    s.lines ??= measure(a, s.source, s.anchors);
    const t = Math.min(1, a.scrollTop / room);
    // Лінія, за якою рівняємо: згори на початку, знизу в кінці. Тож обидва краї збігаються.
    const y = a.scrollTop + t * a.clientHeight;
    const zero = v.getBoundingClientRect().top - v.scrollTop;
    let low = [0, 0];
    let high = [a.scrollHeight, v.scrollHeight];
    for (const [i, x] of s.anchors.entries()) {
      if (x.front) continue;
      const box = x.el.getBoundingClientRect();
      for (const [p, q] of [[s.lines[i].top, box.top - zero], [s.lines[i].bottom, box.bottom - zero]]) {
        if (p <= y && p >= low[0] && q >= low[1]) low = [p, q];
        else if (p > y && p < high[0] && q >= low[1]) high = [p, q];
      }
    }
    const part = high[0] > low[0] ? (y - low[0]) / (high[0] - low[0]) : 0;
    v.scrollTop = low[1] + part * (high[1] - low[1]) - t * v.clientHeight;
  }, [area, pane]);

  const mark = useCallback(
    (reveal: boolean) => {
      const a = area.current;
      const v = pane.current;
      clear(v);
      if (!a || !v) return;
      if (document.activeElement === a) touched.current = true;
      if (!touched.current || a.value !== state.current.source) return;
      const box = paint(state.current.source, state.current.anchors, a.selectionStart, a.selectionEnd);
      if (!box || !reveal) return;
      const frame = v.getBoundingClientRect();
      if (box.top < frame.top + 8 || box.top > frame.bottom - 40) v.scrollTop += box.top - frame.top - frame.height / 3;
    },
    [area, pane],
  );

  // Після кожної правки елементи перегляду нові: зіставляємо заново.
  useEffect(() => {
    if (!on) return;
    const article = pane.current?.querySelector("article");
    let anchors: Anchor[] = [];
    try {
      if (article && parsed?.post) anchors = anchorsOf(parsed.from, source, parsed.post, article);
    } catch {
      // Текст, який не вдалося зіставити, просто не підсвічується.
    }
    state.current = { source, anchors, lines: null };
    mark(false);
  }, [on, source, parsed, pane, mark]);

  const ready = !!parsed;
  useEffect(() => {
    const a = area.current;
    const v = pane.current;
    if (!on || !ready || !a) return;
    let last = "";
    const select = () => {
      if (document.activeElement !== a) return;
      const now = `${a.selectionStart}:${a.selectionEnd}:${a.value.length}`;
      if (now === last) return;
      last = now;
      mark(true);
    };
    const size = new ResizeObserver(() => {
      state.current.lines = null;
      sync();
    });
    size.observe(a);
    a.addEventListener("scroll", sync, { passive: true });
    const events = ["selectionchange", "keyup", "pointerup", "focusin"];
    events.forEach((e) => document.addEventListener(e, select));
    sync();
    mark(true);
    return () => {
      size.disconnect();
      a.removeEventListener("scroll", sync);
      events.forEach((e) => document.removeEventListener(e, select));
      clear(v);
    };
  }, [on, ready, area, pane, sync, mark]);
}
