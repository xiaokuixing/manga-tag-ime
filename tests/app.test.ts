// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, KEY_HOST_MODES, KEY_SNAPSHOT, type AppController, type KeyValueStore } from '../src/app';
import { NAMESPACES, UPSTREAM_URLS } from '../src/core/upstream';
import type { SnapshotEnvelope, SnapshotPayload } from '../src/core/types';

const E_HOST = 'e-hentai.org';
const GENERIC_HOST = 'example-manga.test';

function encodeRawPayload(payload: SnapshotPayload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeRawPayload(base64: string): Promise<string> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return Promise.resolve(new TextDecoder().decode(bytes));
}

function makeEmbedded(): SnapshotEnvelope {
  const payload: SnapshotPayload = {
    namespaces: NAMESPACES.map((ns) => ({ ...ns })),
    tags: [
      [1, 'big breasts', '巨乳'],
      [2, 'big breasts', '巨乳'],
      [1, 'milf', '熟女'],
      [2, 'huge penis', '巨根'],
      [5, 'chinese', '中文'],
      [5, 'translated', '翻译'],
      [7, 'sakura kinomoto', '木之本樱'],
      [0, 'sole female', '仅女性'],
    ],
  };
  return {
    format: 1,
    source: {
      repo: 'https://github.com/EhTagTranslation/Database',
      branch: 'release',
      sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      license: 'CC BY-NC-SA 3.0',
      upstreamVersion: 7,
      fetchedAt: '2026-12-19T00:00:00.000Z',
    },
    tagCount: payload.tags.length,
    payloadGzBase64: encodeRawPayload(payload),
  };
}

class MemoryStore implements KeyValueStore {
  data = new Map<string, unknown>();
  get<T>(key: string, fallback: T): T {
    return this.data.has(key) ? (this.data.get(key) as T) : fallback;
  }
  set<T>(key: string, value: T): void {
    this.data.set(key, value);
  }
}

function makeController(
  host: string,
  overrides: Partial<Parameters<typeof createApp>[0]> = {},
): { controller: AppController; store: MemoryStore; menus: string[] } {
  const store = new MemoryStore();
  const menus: string[] = [];
  const controller = createApp({
    embedded: makeEmbedded(),
    hostname: host,
    storage: store,
    registerMenu: (label) => {
      menus.push(label);
    },
    decode: decodeRawPayload,
    ...overrides,
  });
  return { controller, store, menus };
}

function panel(): HTMLElement {
  const root = document.getElementById('mti-tag-ime-root');
  if (!root?.shadowRoot) throw new Error('Popover host not found');
  return root.shadowRoot.querySelector('.mti-panel') as HTMLElement;
}

function rows(): HTMLElement[] {
  return Array.from(panel().querySelectorAll('.mti-row')) as HTMLElement[];
}

function typeInto(
  input: HTMLInputElement | HTMLTextAreaElement,
  text: string,
  append = false,
): void {
  input.focus();
  const next = append ? `${input.value}${text}` : text;
  input.value = next;
  input.setSelectionRange(next.length, next.length);
  input.dispatchEvent(new window.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }));
}

function press(
  input: HTMLElement,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  input.dispatchEvent(event);
  return event;
}

function makeSearchInput(id = 'f_search', placeholder = '搜索漫画'): HTMLInputElement {
  const form = document.createElement('form');
  form.id = 'searchbox';
  const input = document.createElement('input');
  input.id = id;
  input.name = id;
  input.type = 'search';
  input.placeholder = placeholder;
  form.appendChild(input);
  document.body.appendChild(form);
  return input;
}

describe('universal tag input', () => {
  let controller: AppController | null = null;
  let store: MemoryStore | null = null;
  let menus: string[] = [];

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    controller?.destroy();
    controller = null;
    store = null;
    menus = [];
    vi.restoreAllMocks();
  });

  it('shows Chinese candidates on an E-Hentai search box and inserts exact syntax on Enter', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    store = made.store;
    menus = made.menus;
    await controller.ready;

    const input = makeSearchInput('f_search');
    typeInto(input, '巨乳');

    expect(panel().hidden).toBe(false);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('女性');
    expect(rows()[0].textContent).toContain('巨乳');
    expect(rows()[0].textContent).toContain('big breasts');
    expect(rows()[0].textContent).toContain('f:"big breasts$"');
    expect(rows()[1].textContent).toContain('男性');
    expect(rows()[1].textContent).toContain('m:"big breasts$"');

    const enter = press(input, 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(input.value).toBe('f:"big breasts$" ');
    expect(input.selectionStart).toBe(input.value.length);
    expect(panel().hidden).toBe(true);

    // The male row keeps the E-Hentai shorthand as well.
    typeInto(input, '巨乳');
    press(input, 'ArrowDown');
    press(input, 'Enter');
    expect(input.value).toBe('m:"big breasts$" ');

    // With the panel closed, the script no longer intercepts Enter.
    const secondEnter = press(input, 'Enter');
    expect(secondEnter.defaultPrevented).toBe(false);
  });

  it('supports keyboard navigation, Shift+Enter exclusion and Tab insertion', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    await controller.ready;

    const input = makeSearchInput();
    typeInto(input, '巨');
    expect(rows().length).toBe(3);
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');

    const down = press(input, 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(rows()[1].getAttribute('aria-selected')).toBe('true');
    press(input, 'ArrowDown');
    expect(rows()[2].getAttribute('aria-selected')).toBe('true');

    press(input, 'Enter', { shiftKey: true });
    expect(input.value).toBe('-m:"huge penis$" ');

    typeInto(input, '熟女', true);
    expect(rows()).toHaveLength(1);
    press(input, 'Tab');
    expect(input.value).toBe('-m:"huge penis$" f:milf$ ');
  });

  it('does not pop up while the IME is composing, then queries on compositionend', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    await controller.ready;

    const input = makeSearchInput();
    input.focus();
    input.dispatchEvent(new window.CompositionEvent('compositionstart', { bubbles: true }));
    input.value = '巨乳';
    input.setSelectionRange(2, 2);
    input.dispatchEvent(new window.InputEvent('input', { bubbles: true, inputType: 'insertCompositionText' }));
    expect(panel().hidden).toBe(true);

    input.dispatchEvent(new window.CompositionEvent('compositionend', { bubbles: true, data: '巨乳' }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(panel().hidden).toBe(false);
    expect(rows()).toHaveLength(2);

    press(input, 'Enter');
    expect(input.value).toBe('f:"big breasts$" ');
  });

  it('ignores non-search inputs such as comments and passwords', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    await controller.ready;

    const comment = document.createElement('textarea');
    comment.name = 'comment';
    comment.placeholder = '写下评论';
    document.body.appendChild(comment);
    typeInto(comment, '巨乳');
    expect(panel().hidden).toBe(true);

    const password = document.createElement('input');
    password.type = 'password';
    password.name = 'password';
    document.body.appendChild(password);
    typeInto(password, '巨乳');
    expect(panel().hidden).toBe(true);
  });

  it('detects an unlabeled search box through its form submit control', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    await controller.ready;

    const form = document.createElement('form');
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'wd_01';
    input.className = 'account-search';
    input.placeholder = '输入漫画名';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'search-btn';
    form.append(input, button);
    document.body.appendChild(form);

    typeInto(input, '巨乳');
    expect(panel().hidden).toBe(false);
    expect(rows()[0].textContent).toContain('big breasts');
  });

  it('uses generic English and canonical Chinese modes outside E-Hentai', async () => {
    const made = makeController(GENERIC_HOST);
    controller = made.controller;
    await controller.ready;
    expect(controller.getFormatMode()).toBe('en');

    const input = makeSearchInput('q', '搜索漫画');

    // A same-name male/female twin becomes three rows: neutral, female, male.
    typeInto(input, '巨乳');
    expect(panel().hidden).toBe(false);
    expect(rows()).toHaveLength(3);
    expect(rows()[0].querySelector('.mti-key')).toBeNull();
    expect(rows()[0].querySelector('.mti-zh')?.textContent).toBe('巨乳');
    expect(rows()[0].querySelector('.mti-en')?.textContent).toBe('big breasts');
    expect(rows()[0].textContent).toContain('通用');
    expect(rows()[1].querySelector('.mti-zh')?.textContent).toBe('女性巨乳');
    expect(rows()[1].querySelector('.mti-en')?.textContent).toBe('female:big breasts');
    expect(rows()[2].querySelector('.mti-zh')?.textContent).toBe('男性巨乳');
    expect(rows()[2].querySelector('.mti-en')?.textContent).toBe('male:big breasts');
    press(input, 'Enter');
    expect(input.value).toBe('big breasts ');

    typeInto(input, '巨乳');
    press(input, 'ArrowDown');
    expect(rows()[1].getAttribute('aria-selected')).toBe('true');
    press(input, 'Enter');
    expect(input.value).toBe('female:big breasts ');

    typeInto(input, '巨乳');
    press(input, 'ArrowDown');
    press(input, 'ArrowDown');
    expect(rows()[2].getAttribute('aria-selected')).toBe('true');
    press(input, 'Enter');
    expect(input.value).toBe('male:big breasts ');

    // A tag with no male twin stays a single bare English word.
    typeInto(input, '熟女');
    expect(rows()).toHaveLength(1);
    press(input, 'Enter');
    expect(input.value).toBe('milf ');

    controller.setHostMode('zh');
    expect(controller.getFormatMode()).toBe('zh');
    typeInto(input, '巨乳');
    expect(rows()).toHaveLength(2);
    expect(rows()[0].querySelector('.mti-zh')?.textContent).toBe('巨乳');
    press(input, 'Enter');
    expect(input.value).toBe('巨乳 ');

    typeInto(input, '熟女');
    press(input, 'Enter');
    expect(input.value).toBe('熟女 ');

    controller.setHostMode('off');
    expect(controller.getFormatMode()).toBe('off');
    typeInto(input, '巨乳');
    expect(panel().hidden).toBe(true);
    expect(rows()).toHaveLength(0);
  });

  it('remembers per-host mode overrides in storage and registers menu commands', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    store = made.store;
    menus = made.menus;
    await controller.ready;

    expect(menus).toContain('更新标签库');
    expect(controller.getFormatMode()).toBe('eh');
    controller.setHostMode('en');
    const saved = store.get<Record<string, string>>(KEY_HOST_MODES, {});
    expect(saved[E_HOST]).toBe('en');
    expect(controller.getFormatMode()).toBe('en');
  });

  it('defaults to canonical Chinese mode on known Chinese keyword sites', async () => {
    const made = makeController('www.jmcomic1.me');
    controller = made.controller;
    await controller.ready;
    expect(controller.getFormatMode()).toBe('zh');
  });

  it('treats qy0.ru as a Chinese tag site and inserts Chinese names', async () => {
    for (const host of ['qy0.ru', 'www.qy0.ru']) {
      controller?.destroy();
      controller = null;
      const made = makeController(host);
      controller = made.controller;
      await controller.ready;
      expect(controller.getFormatMode()).toBe('zh');

      const input = makeSearchInput('q', '搜索漫画');
      typeInto(input, '巨乳');
      expect(rows()).toHaveLength(2);
      expect(rows()[0].querySelector('.mti-en')?.textContent).toBe('big breasts');
      press(input, 'Enter');
      expect(input.value).toBe('巨乳 ');
      input.remove();
    }
  });

  it('avoids inserting the same E-Hentai tag twice', async () => {
    const made = makeController(E_HOST);
    controller = made.controller;
    await controller.ready;
    const input = makeSearchInput();

    typeInto(input, '巨乳');
    press(input, 'Enter');
    expect(input.value).toBe('f:"big breasts$" ');

    typeInto(input, `${input.value}巨乳`);
    expect(rows()).toHaveLength(2);
    press(input, 'Enter');
    expect(input.value).toBe('f:"big breasts$" 巨乳');
    const root = document.getElementById('mti-tag-ime-root') as HTMLElement;
    expect(root.shadowRoot?.querySelector('.mti-toast')?.textContent).toContain('已经在搜索框');
  });

  it('updates the tag library manually and keeps the old one on failure', async () => {
    const tags: Array<[number, string, string]> = [];
    for (let i = 0; i < 40_000; i++) tags.push([1, `fixture tag ${i}`, `测试标签${i}`]);
    const upstream = {
      version: 7,
      head: { sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      data: [{ namespace: 'female', data: Object.fromEntries(tags.map(([, en, zh]) => [en, { name: zh }])) }],
    };

    const fetchText = vi.fn(async (url: string) => {
      if (url === UPSTREAM_URLS[1]) return JSON.stringify(upstream);
      throw new Error('primary mirror down');
    });
    const made = makeController(E_HOST, { fetchText });
    controller = made.controller;
    store = made.store;
    await controller.ready;

    const result = await controller.updateTags();
    expect(result.ok).toBe(true);
    expect(controller.getTagCount()).toBe(40_000);
    expect(fetchText).toHaveBeenCalledTimes(2);
    expect(store.data.has(KEY_SNAPSHOT)).toBe(true);
    const saved = store.get<SnapshotEnvelope>(KEY_SNAPSHOT, {} as SnapshotEnvelope);
    expect(saved.source.sha).toBe('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');

    const again = await controller.updateTags();
    expect(again.ok).toBe(true);
    expect(again.message).toContain('已是最新');

    controller.destroy();
    controller = null;

    const failing = makeController(E_HOST, {
      fetchText: async () => {
        throw new Error('offline');
      },
    });
    controller = failing.controller;
    await controller.ready;
    const failed = await controller.updateTags();
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain('更新失败');
    expect(controller.getTagCount()).toBe(8);
  });
});
