import { eventInputFrom, isSearchInput, isSiteMode, resolveSiteMode, type TextInput } from './adapters/sites';
import { buildCandidates, type Candidate } from './core/candidates';
import { buildDatabase, gunzipBase64, loadSnapshot, type GzipDecoder } from './core/db';
import {
  buildReplacement,
  formatTag,
  getActiveToken,
  isDuplicateTag,
  modeDescription,
} from './core/format';
import { hasChinese } from './core/search';
import type { FormatMode, LoadedSnapshot, SiteMode, SnapshotEnvelope, SourceMeta, TagDatabase } from './core/types';
import {
  buildUpdatedEnvelope,
  isNewerSnapshot,
  isSnapshotEnvelope,
  isUpstreamDb,
  UPSTREAM_URLS,
} from './core/upstream';
import { TagPopover } from './ui/popover';

export const KEY_HOST_MODES = 'mti:hostModes:v1';
export const KEY_SNAPSHOT = 'mti:snapshot:v1';

export interface KeyValueStore {
  get<T>(key: string, fallback: T): T;
  set<T>(key: string, value: T): void;
}

export interface AppOptions {
  embedded: SnapshotEnvelope;
  doc?: Document;
  win?: Window;
  hostname?: string;
  storage?: KeyValueStore;
  fetchText?: (url: string) => Promise<string>;
  registerMenu?: (label: string, handler: () => void) => void;
  decode?: GzipDecoder;
}

export interface UpdateResult {
  ok: boolean;
  message: string;
}

export interface AppController {
  ready: Promise<void>;
  destroy(): void;
  updateTags(): Promise<UpdateResult>;
  setHostMode(mode: SiteMode): void;
  getFormatMode(): FormatMode | 'off';
  getTagCount(): number;
}

const EMPTY_STORAGE: KeyValueStore = {
  get: <T>(_key: string, fallback: T): T => fallback,
  set: () => {},
};

const SITE_MODE_LABEL: Record<SiteMode, string> = {
  auto: '自动',
  eh: 'E-Hentai 原生标签',
  en: '通用英文',
  zh: '中文规范名',
  off: '停用',
};

function readHostModes(storage: KeyValueStore): Record<string, SiteMode> {
  const raw = storage.get<unknown>(KEY_HOST_MODES, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, SiteMode> = {};
  for (const [host, mode] of Object.entries(raw as Record<string, unknown>)) {
    if (isSiteMode(mode)) out[host.toLowerCase()] = mode;
  }
  return out;
}

function dateLabel(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso || '未知';
  try {
    return new Date(t).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return new Date(t).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function setNativeValue(el: TextInput, win: Window & typeof globalThis, value: string): void {
  const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

function dispatchInput(el: TextInput, win: Window & typeof globalThis, data: string): void {
  let event: Event;
  if (typeof win.InputEvent === 'function') {
    event = new win.InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: 'insertReplacementText',
      data,
    });
  } else {
    event = new win.Event('input', { bubbles: true, composed: true });
  }
  el.dispatchEvent(event);
}

export function createApp(options: AppOptions): AppController {
  const doc = options.doc ?? document;
  const win = (options.win ?? doc.defaultView ?? window) as Window & typeof globalThis;
  const hostname = (options.hostname ?? win.location?.hostname ?? '').toLowerCase();
  const storage = options.storage ?? EMPTY_STORAGE;
  const decode = options.decode ?? gunzipBase64;

  const hostModes = readHostModes(storage);
  let formatMode: FormatMode | 'off' = resolveSiteMode(hostname, hostModes[hostname]);
  let db: TagDatabase | null = null;
  let sourceMeta: SourceMeta = options.embedded.source;
  let tagCount = options.embedded.tagCount;
  let activeEl: TextInput | null = null;
  let composingEl: TextInput | null = null;
  let results: Candidate[] = [];
  let activeIndex = 0;
  let updating = false;
  let destroyed = false;

  const popover = new TagPopover(doc, {
    onPick: (index, modifiers) => pick(index, modifiers.exclude),
    onHover: (index) => {
      activeIndex = index;
      popover.setActive(index);
    },
  });

  function hidePanel(): void {
    results = [];
    activeIndex = 0;
    popover.hide();
  }

  function clearActive(): void {
    activeEl = null;
    composingEl = null;
    hidePanel();
  }

  function refreshActive(): void {
    if (activeEl && activeEl.isConnected) handleInput(activeEl);
    else hidePanel();
  }

  function handleInput(el: TextInput): void {
    if (destroyed || formatMode === 'off' || !db || composingEl === el) {
      hidePanel();
      return;
    }
    if (el !== activeEl) return;
    const value = el.value;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const token = getActiveToken(value, start, end);
    const query = token.text.trim();
    if (!query || !hasChinese(query)) {
      hidePanel();
      return;
    }
    const found = buildCandidates(db, query, formatMode, 30);
    if (!found.length) {
      hidePanel();
      return;
    }
    results = found;
    activeIndex = 0;
    popover.show({ anchor: el, results, activeIndex, mode: formatMode });
  }

  function pick(index: number, exclude: boolean): void {
    const el = activeEl;
    const chosen = results[index];
    if (!el || !chosen || formatMode === 'off') return;
    const currentMode = formatMode;
    const value = el.value;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const token = getActiveToken(value, start, end);
    if (!token.text.trim()) {
      hidePanel();
      return;
    }
    const formatted = formatTag(chosen.tag, currentMode, currentMode === 'eh' && exclude, chosen.variant);
    if (currentMode === 'eh' && isDuplicateTag(value, formatted)) {
      hidePanel();
      popover.showToast('这个标签已经在搜索框里了');
      return;
    }
    const replaced = buildReplacement(value, token, formatted);
    setNativeValue(el, win, replaced.value);
    try {
      el.setSelectionRange(replaced.caret, replaced.caret);
    } catch {
      // Some input types do not support selection ranges; value replacement still works.
    }
    dispatchInput(el, win, formatted);
    hidePanel();
  }

  function onFocusIn(event: Event): void {
    const el = eventInputFrom(event);
    if (el && isSearchInput(el)) activeEl = el;
  }

  function onInput(event: Event): void {
    const inputEvent = event as InputEvent;
    if (inputEvent.isComposing) return;
    const el = eventInputFrom(event);
    if (!el || !isSearchInput(el)) return;
    if (el !== activeEl) activeEl = el;
    handleInput(el);
  }

  function onCompositionStart(event: Event): void {
    const el = eventInputFrom(event);
    if (!el || !isSearchInput(el)) return;
    composingEl = el;
    if (el === activeEl) hidePanel();
  }

  function onCompositionEnd(event: Event): void {
    const el = eventInputFrom(event);
    if (!el || el !== composingEl) return;
    composingEl = null;
    if (el !== activeEl || destroyed) return;
    win.setTimeout(() => {
      if (!destroyed && activeEl === el && el.isConnected) handleInput(el);
    }, 0);
  }

  function onKeyDown(event: Event): void {
    const keyEvent = event as KeyboardEvent;
    const el = eventInputFrom(event);
    if (!el || el !== activeEl) return;
    if (keyEvent.isComposing || composingEl === el || keyEvent.keyCode === 229) return;
    if (!popover.isOpen || !results.length) return;

    const key = keyEvent.key;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      const delta = key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + delta + results.length) % results.length;
      popover.setActive(activeIndex);
      return;
    }
    if (key === 'Enter') {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      keyEvent.stopImmediatePropagation();
      pick(activeIndex, keyEvent.shiftKey && formatMode === 'eh');
      return;
    }
    if (key === 'Tab') {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      keyEvent.stopImmediatePropagation();
      pick(activeIndex, false);
      return;
    }
    if (key === 'Escape') {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      hidePanel();
    }
  }

  function onFocusOut(event: Event): void {
    const el = eventInputFrom(event);
    if (el && el === activeEl) clearActive();
  }

  function onScroll(): void {
    if (!popover.isOpen) return;
    if (!activeEl || !activeEl.isConnected) {
      clearActive();
      return;
    }
    popover.reposition();
  }

  function onResize(): void {
    onScroll();
  }

  const listeners: Array<[EventTarget, string, EventListener, boolean]> = [
    [doc, 'focusin', onFocusIn, true],
    [doc, 'input', onInput, true],
    [doc, 'compositionstart', onCompositionStart, true],
    [doc, 'compositionend', onCompositionEnd, true],
    [doc, 'keydown', onKeyDown, true],
    [doc, 'focusout', onFocusOut, true],
    [win, 'scroll', onScroll, true],
    [win, 'resize', onResize, false],
  ];
  for (const [target, type, listener, capture] of listeners) {
    target.addEventListener(type, listener, capture);
  }

  async function loadInitial(): Promise<void> {
    let loaded: LoadedSnapshot | null = null;
    const stored = storage.get<unknown>(KEY_SNAPSHOT, null);
    if (isSnapshotEnvelope(stored) && isNewerSnapshot(stored.source, options.embedded.source)) {
      try {
        loaded = await loadSnapshot(stored, decode);
      } catch {
        loaded = null;
      }
    }
    if (!loaded) loaded = await loadSnapshot(options.embedded, decode);
    if (destroyed) return;
    db = loaded.db;
    sourceMeta = loaded.source;
    tagCount = loaded.tagCount;
  }

  const ready = loadInitial().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    popover.showToast(`标签库加载失败：${message}`, 5000);
    throw err;
  });

  function setHostMode(mode: SiteMode): void {
    hostModes[hostname] = mode;
    try {
      storage.set(KEY_HOST_MODES, hostModes);
    } catch {
      // The mode still applies for this page even if persistence fails.
    }
    formatMode = resolveSiteMode(hostname, mode);
    clearActive();
    if (mode === 'off') popover.showToast('本站已停用。可在脚本菜单里重新启用。');
    else if (mode === 'auto') popover.showToast(`本站已恢复自动模式：${modeDescription(formatMode as FormatMode)}`);
    else popover.showToast(`本站已设为：${SITE_MODE_LABEL[mode]}`);
  }

  async function updateTags(): Promise<UpdateResult> {
    if (updating) return { ok: false, message: '正在更新标签库，请稍候' };
    if (!options.fetchText) {
      const message = '当前环境不支持在线更新';
      popover.showToast(message);
      return { ok: false, message };
    }
    updating = true;
    popover.showToast('正在更新标签库，请稍候…', 120_000);
    let lastError = '';
    try {
      for (const url of UPSTREAM_URLS) {
        try {
          const text = await options.fetchText(url);
          const raw: unknown = JSON.parse(text);
          if (!isUpstreamDb(raw)) throw new Error('上游数据结构不符合预期');
          const built = await buildUpdatedEnvelope(raw, { fetchedFrom: url });
          if (built.envelope.source.sha && sourceMeta.sha && built.envelope.source.sha === sourceMeta.sha) {
            const message = `标签库已是最新（${tagCount} 条）`;
            popover.showToast(message);
            return { ok: true, message };
          }
          let saved = true;
          try {
            storage.set(KEY_SNAPSHOT, built.envelope);
          } catch {
            saved = false;
          }
          db = buildDatabase(built.payload);
          sourceMeta = built.envelope.source;
          tagCount = built.envelope.tagCount;
          refreshActive();
          const message = saved
            ? `标签库已更新：${tagCount} 条`
            : `标签库已更新（${tagCount} 条），但保存到本地失败，仅本次会话生效`;
          popover.showToast(message, saved ? 2800 : 4500);
          return { ok: true, message };
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }
      }
      const message = `标签库更新失败，继续使用现有标签库${lastError ? `（${lastError}）` : ''}`;
      popover.showToast(message, 5000);
      return { ok: false, message };
    } finally {
      updating = false;
    }
  }

  function aboutText(): string {
    return [
      `标签库：${tagCount} 条 / ${db?.namespaces.length ?? 0} 个命名空间`,
      `来源：${sourceMeta.repo} @ ${sourceMeta.sha ? sourceMeta.sha.slice(0, 8) : '未知'}`,
      `许可：${sourceMeta.license} · 更新于 ${dateLabel(sourceMeta.fetchedAt)}`,
      'E 站使用原生精确标签；其他站为通用英文或中文规范名，能否命中取决于该站自己的标签体系。',
    ].join('\n');
  }

  if (options.registerMenu) {
    options.registerMenu('更新标签库', () => void updateTags());
    options.registerMenu('本站：自动模式', () => setHostMode('auto'));
    options.registerMenu('本站：E-Hentai 原生标签', () => setHostMode('eh'));
    options.registerMenu('本站：通用英文标签', () => setHostMode('en'));
    options.registerMenu('本站：中文规范名', () => setHostMode('zh'));
    options.registerMenu('本站：停用', () => setHostMode('off'));
    options.registerMenu('关于与数据来源', () => popover.showToast(aboutText(), 6500));
  }

  return {
    ready,
    destroy(): void {
      destroyed = true;
      for (const [target, type, listener, capture] of listeners) {
        target.removeEventListener(type, listener, capture);
      }
      popover.destroy();
    },
    updateTags,
    setHostMode,
    getFormatMode: () => formatMode,
    getTagCount: () => tagCount,
  };
}
