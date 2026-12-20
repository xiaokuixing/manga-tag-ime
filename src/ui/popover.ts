import type { Candidate } from '../core/candidates';
import { formatTag, modeDescription } from '../core/format';
import type { FormatMode } from '../core/types';

export interface PickModifiers {
  exclude: boolean;
}

export interface PopoverCallbacks {
  onPick: (index: number, modifiers: PickModifiers) => void;
  onHover: (index: number) => void;
}

export interface ShowOptions {
  anchor: HTMLInputElement | HTMLTextAreaElement;
  results: Candidate[];
  activeIndex: number;
  mode: FormatMode;
}

const HOST_ID = 'mti-tag-ime-root';

const CSS = `
.mti-root {
  --mti-bg: #ffffff;
  --mti-border: #d8dee6;
  --mti-text: #1f2328;
  --mti-muted: #6b7280;
  --mti-accent: #1d4ed8;
  --mti-active: #eef4ff;
  --mti-active-border: #bfd3ff;
  --mti-head-bg: #f7f9fc;
  --mti-mark: #fde68a;
  --mti-key-bg: #f1f5f9;
  --mti-key-fg: #475569;
  --mti-shadow: 0 14px 36px rgba(15, 23, 42, 0.2), 0 2px 6px rgba(15, 23, 42, 0.08);
  --ns-f-bg: #fce7f3; --ns-f-fg: #9d174d;
  --ns-m-bg: #dbeafe; --ns-m-fg: #1e40af;
  --ns-x-bg: #ede9fe; --ns-x-fg: #5b21b6;
  --ns-o-bg: #dcfce7; --ns-o-fg: #166534;
  --ns-l-bg: #cffafe; --ns-l-fg: #155e75;
  --ns-p-bg: #ffedd5; --ns-p-fg: #9a3412;
  --ns-c-bg: #fef3c7; --ns-c-fg: #92400e;
  --ns-a-bg: #e0e7ff; --ns-a-fg: #3730a3;
  --ns-g-bg: #f3e8ff; --ns-g-fg: #6b21a8;
  --ns-cos-bg: #fae8ff; --ns-cos-fg: #86198f;
  --ns-loc-bg: #e5e7eb; --ns-loc-fg: #374151;
  --ns-any-bg: #e5e7eb; --ns-any-fg: #374151;
  all: initial;
  display: block;
  direction: ltr;
  text-align: left;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: var(--mti-text);
}
@media (prefers-color-scheme: dark) {
  .mti-root {
    --mti-bg: #1f2328;
    --mti-border: #3d444d;
    --mti-text: #e6edf3;
    --mti-muted: #9aa4b2;
    --mti-accent: #8ab4ff;
    --mti-active: #1c2a3f;
    --mti-active-border: #35507a;
    --mti-head-bg: #171b20;
    --mti-mark: #6b5410;
    --mti-key-bg: #2a3038;
    --mti-key-fg: #b6c2cf;
    --mti-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.35);
    --ns-f-bg: #4a1d33; --ns-f-fg: #fbcfe8;
    --ns-m-bg: #1e3a5f; --ns-m-fg: #bfdbfe;
    --ns-x-bg: #35245c; --ns-x-fg: #ddd6fe;
    --ns-o-bg: #173d2a; --ns-o-fg: #bbf7d0;
    --ns-l-bg: #15414d; --ns-l-fg: #a5f3fc;
    --ns-p-bg: #4a2a14; --ns-p-fg: #fed7aa;
    --ns-c-bg: #46330f; --ns-c-fg: #fde68a;
    --ns-a-bg: #272c5c; --ns-a-fg: #c7d2fe;
    --ns-g-bg: #3b1f52; --ns-g-fg: #e9d5ff;
    --ns-cos-bg: #4a1d49; --ns-cos-fg: #f5d0fe;
    --ns-loc-bg: #2d333b; --ns-loc-fg: #d1d5db;
    --ns-any-bg: #2d333b; --ns-any-fg: #d1d5db;
  }
}
.mti-root *, .mti-root *::before, .mti-root *::after { box-sizing: border-box; }
.mti-panel {
  position: fixed;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  max-height: min(360px, 55vh);
  overflow: hidden;
  pointer-events: auto;
  background: var(--mti-bg);
  border: 1px solid var(--mti-border);
  border-radius: 10px;
  box-shadow: var(--mti-shadow);
  color: var(--mti-text);
}
.mti-panel[hidden] { display: none !important; }
.mti-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: 0 0 auto;
  padding: 6px 10px;
  background: var(--mti-head-bg);
  border-bottom: 1px solid var(--mti-border);
  font-size: 11px;
  color: var(--mti-muted);
}
.mti-mode { font-weight: 700; color: var(--mti-accent); }
.mti-count { white-space: nowrap; }
.mti-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 4px; scrollbar-width: thin; }
.mti-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 7px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
}
.mti-row[aria-selected="true"] {
  background: var(--mti-active);
  box-shadow: inset 0 0 0 1px var(--mti-active-border);
}
.mti-badge {
  flex: 0 0 auto;
  min-width: 34px;
  padding: 2px 5px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.35;
  text-align: center;
  white-space: nowrap;
  background: var(--ns-o-bg);
  color: var(--ns-o-fg);
}
.mti-badge.mti-ns-female { background: var(--ns-f-bg); color: var(--ns-f-fg); }
.mti-badge.mti-ns-male { background: var(--ns-m-bg); color: var(--ns-m-fg); }
.mti-badge.mti-ns-mixed { background: var(--ns-x-bg); color: var(--ns-x-fg); }
.mti-badge.mti-ns-other { background: var(--ns-o-bg); color: var(--ns-o-fg); }
.mti-badge.mti-ns-language { background: var(--ns-l-bg); color: var(--ns-l-fg); }
.mti-badge.mti-ns-parody { background: var(--ns-p-bg); color: var(--ns-p-fg); }
.mti-badge.mti-ns-character { background: var(--ns-c-bg); color: var(--ns-c-fg); }
.mti-badge.mti-ns-artist { background: var(--ns-a-bg); color: var(--ns-a-fg); }
.mti-badge.mti-ns-group { background: var(--ns-g-bg); color: var(--ns-g-fg); }
.mti-badge.mti-ns-cosplayer { background: var(--ns-cos-bg); color: var(--ns-cos-fg); }
.mti-badge.mti-ns-location { background: var(--ns-loc-bg); color: var(--ns-loc-fg); }
.mti-badge.mti-ns-any { background: var(--ns-any-bg); color: var(--ns-any-fg); }
.mti-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.mti-zh, .mti-en { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mti-zh { font-size: 13.5px; font-weight: 600; color: var(--mti-text); }
.mti-en { font-size: 11.5px; color: var(--mti-muted); }
.mti-root mark { background: var(--mti-mark); color: inherit; padding: 0 1px; border-radius: 2px; font-weight: 700; }
.mti-key {
  flex: 0 1 auto;
  max-width: 40%;
  padding: 2px 5px;
  border-radius: 4px;
  background: var(--mti-key-bg);
  color: var(--mti-key-fg);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mti-foot {
  flex: 0 0 auto;
  padding: 5px 10px;
  border-top: 1px solid var(--mti-border);
  background: var(--mti-head-bg);
  color: var(--mti-muted);
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mti-toast {
  position: fixed;
  left: 50%;
  bottom: 28px;
  z-index: 2147483647;
  max-width: min(520px, calc(100vw - 32px));
  padding: 8px 14px;
  border-radius: 8px;
  background: #111827;
  color: #f9fafb;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
  font-size: 12.5px;
  line-height: 1.5;
  text-align: center;
  white-space: pre-line;
  pointer-events: none;
  opacity: 0;
  transform: translateX(-50%) translateY(6px);
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.mti-toast[hidden] { display: none !important; }
.mti-toast.mti-toast-show { opacity: 1; transform: translateX(-50%) translateY(0); }
@media (max-width: 480px) {
  .mti-key { display: none; }
}
`;

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function appendHighlighted(
  doc: Document,
  parent: HTMLElement,
  text: string,
  start: number,
  end: number,
): void {
  if (start < 0 || end <= start || end > text.length) {
    parent.textContent = text;
    return;
  }
  if (start > 0) parent.appendChild(doc.createTextNode(text.slice(0, start)));
  const mark = doc.createElement('mark');
  mark.textContent = text.slice(start, end);
  parent.appendChild(mark);
  if (end < text.length) parent.appendChild(doc.createTextNode(text.slice(end)));
}

export class TagPopover {
  readonly host: HTMLElement;
  private readonly doc: Document;
  private readonly root: ShadowRoot;
  private readonly panel: HTMLElement;
  private readonly list: HTMLElement;
  private readonly headMode: HTMLElement;
  private readonly headCount: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly toast: HTMLElement;

  private open = false;
  private anchor: HTMLInputElement | HTMLTextAreaElement | null = null;
  private results: Candidate[] = [];
  private activeIndex = 0;
  private mode: FormatMode = 'en';
  private toastTimer: number | null = null;
  private readonly win: Window | null;

  constructor(doc: Document, private readonly callbacks: PopoverCallbacks) {
    this.doc = doc;
    this.win = doc.defaultView;

    this.host = doc.createElement('div');
    this.host.id = HOST_ID;
    this.host.setAttribute('data-mti-ui', 'true');
    const hs = this.host.style;
    hs.setProperty('all', 'initial', 'important');
    hs.setProperty('position', 'fixed', 'important');
    hs.setProperty('top', '0', 'important');
    hs.setProperty('left', '0', 'important');
    hs.setProperty('width', '0', 'important');
    hs.setProperty('height', '0', 'important');
    hs.setProperty('z-index', '2147483647', 'important');
    hs.setProperty('pointer-events', 'none', 'important');

    this.root = this.host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    this.root.appendChild(style);

    const wrap = el(doc, 'div', 'mti-root');
    this.root.appendChild(wrap);

    this.panel = el(doc, 'div', 'mti-panel');
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'listbox');
    this.panel.setAttribute('aria-label', '标签候选');

    const head = el(doc, 'div', 'mti-head');
    this.headMode = el(doc, 'span', 'mti-mode');
    this.headCount = el(doc, 'span', 'mti-count');
    head.append(this.headMode, this.headCount);

    this.list = el(doc, 'div', 'mti-list');
    this.foot = el(doc, 'div', 'mti-foot');

    this.panel.append(head, this.list, this.foot);
    this.toast = el(doc, 'div', 'mti-toast');
    this.toast.hidden = true;
    wrap.append(this.panel, this.toast);

    (doc.documentElement || doc.body).appendChild(this.host);
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(options: ShowOptions): void {
    this.anchor = options.anchor;
    this.results = options.results;
    this.activeIndex = Math.max(0, Math.min(options.activeIndex, options.results.length - 1));
    this.mode = options.mode;
    this.open = options.results.length > 0;

    this.headMode.textContent = modeDescription(options.mode);
    this.headCount.textContent =
      options.results.length >= 30 ? '显示前 30 条' : `命中 ${options.results.length} 条`;
    this.foot.textContent =
      options.mode === 'eh'
        ? '↑↓ 选择 · Enter/Tab 插入 · Shift+Enter 排除 · Esc 关闭'
        : '↑↓ 选择 · Enter/Tab 插入 · Esc 关闭';
    this.renderList();
    this.panel.hidden = !this.open;
    if (this.open) {
      this.reposition();
      this.scrollActiveIntoView();
    }
  }

  setActive(index: number): void {
    if (!this.results.length) return;
    const next = Math.max(0, Math.min(index, this.results.length - 1));
    if (next === this.activeIndex) return;
    this.activeIndex = next;
    const rows = this.list.children;
    for (let i = 0; i < rows.length; i++) {
      rows[i].setAttribute('aria-selected', i === next ? 'true' : 'false');
    }
    this.scrollActiveIntoView();
  }

  reposition(): void {
    if (!this.open || !this.anchor) return;
    const view = this.doc.defaultView;
    const vw = view?.innerWidth || this.doc.documentElement.clientWidth || 1024;
    const vh = view?.innerHeight || this.doc.documentElement.clientHeight || 768;
    const rect = this.anchor.getBoundingClientRect();
    const gap = 6;

    const desired = Math.max(rect.width, 340);
    const width = Math.max(220, Math.min(desired, 460, vw - 16));
    const left = Math.max(8, Math.min(rect.left, Math.max(8, vw - width - 8)));

    const panelHeight = this.panel.offsetHeight || 320;
    const below = rect.bottom + gap;
    const above = rect.top - gap - panelHeight;
    let top: number;
    if (below + panelHeight <= vh - 8 || above < 8) {
      top = Math.min(below, Math.max(8, vh - panelHeight - 8));
    } else {
      top = Math.max(8, above);
    }

    this.panel.style.left = `${Math.round(left)}px`;
    this.panel.style.top = `${Math.round(top)}px`;
    this.panel.style.width = `${Math.round(width)}px`;
  }

  hide(): void {
    this.open = false;
    this.anchor = null;
    this.results = [];
    this.panel.hidden = true;
    this.list.textContent = '';
  }

  showToast(text: string, duration = 2800): void {
    if (this.toastTimer !== null) {
      this.win?.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toast.classList.remove('mti-toast-show');
    // Restart the transition even if a previous toast is still visible.
    void this.toast.offsetWidth;
    this.toast.classList.add('mti-toast-show');
    this.toastTimer = this.win?.setTimeout(() => {
      this.toast.classList.remove('mti-toast-show');
      this.toastTimer = this.win?.setTimeout(() => {
        this.toast.hidden = true;
        this.toastTimer = null;
      }, 180) ?? null;
    }, duration) ?? null;
  }

  destroy(): void {
    if (this.toastTimer !== null) this.win?.clearTimeout(this.toastTimer);
    this.host.remove();
  }

  private renderList(): void {
    this.list.textContent = '';
    this.results.forEach((result, index) => {
      const row = el(this.doc, 'div', 'mti-row');
      row.id = `mti-opt-${index}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', index === this.activeIndex ? 'true' : 'false');

      const badge = el(this.doc, 'span', `mti-badge mti-ns-${result.badgeClass}`, result.badgeLabel);
      badge.title = result.variant ? result.badgeLabel : `${result.tag.ns} / ${result.badgeLabel}`;

      const main = el(this.doc, 'span', 'mti-main');
      const zh = el(this.doc, 'span', 'mti-zh');
      if (result.matchedIn === 'zh') {
        appendHighlighted(this.doc, zh, result.displayZh, result.matchStart, result.matchEnd);
      } else {
        zh.textContent = result.displayZh;
      }
      const en = el(this.doc, 'span', 'mti-en');
      if (result.matchedIn === 'en') {
        appendHighlighted(this.doc, en, result.displayEn, result.matchStart, result.matchEnd);
      } else {
        en.textContent = result.displayEn;
      }
      main.append(zh, en);
      row.append(badge, main);

      if (this.mode === 'eh') {
        row.append(el(this.doc, 'span', 'mti-key', formatTag(result.tag, 'eh')));
      }

      row.addEventListener('pointerdown', (event) => {
        event.preventDefault();
      });
      row.addEventListener('click', (event) => {
        this.callbacks.onPick(index, { exclude: this.mode === 'eh' && event.shiftKey });
      });
      row.addEventListener('mouseenter', () => {
        this.callbacks.onHover(index);
      });
      this.list.appendChild(row);
    });
  }

  private scrollActiveIntoView(): void {
    const row = this.list.children[this.activeIndex] as HTMLElement | undefined;
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' });
    }
  }
}
