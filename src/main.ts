import { createApp, type KeyValueStore } from './app';
import type { SnapshotEnvelope } from './core/types';
import { EMBEDDED_SNAPSHOT } from './generated/snapshot';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_registerMenuCommand(name: string, handler: () => void): void | number;
declare function GM_xmlhttpRequest(details: {
  method: string;
  url: string;
  timeout?: number;
  onload?: (response: { status: number; responseText: string }) => void;
  onerror?: (response?: unknown) => void;
  ontimeout?: () => void;
}): void;

function gmFetchText(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      timeout: 60_000,
      onload: (response) => {
        if (response.status >= 200 && response.status < 300) resolve(response.responseText);
        else reject(new Error(`HTTP ${response.status}`));
      },
      onerror: () => reject(new Error('network error')),
      ontimeout: () => reject(new Error('request timeout')),
    });
  });
}

const storage: KeyValueStore = {
  get<T>(key: string, fallback: T): T {
    try {
      const value = GM_getValue<unknown>(key, fallback);
      return (value === undefined ? fallback : value) as T;
    } catch {
      return fallback;
    }
  },
  set<T>(key: string, value: T): void {
    GM_setValue(key, value);
  },
};

(function boot(): void {
  if (document.getElementById('mti-tag-ime-root')) return;
  const controller = createApp({
    embedded: EMBEDDED_SNAPSHOT as unknown as SnapshotEnvelope,
    doc: document,
    win: window,
    hostname: location.hostname,
    storage,
    fetchText: gmFetchText,
    registerMenu: (label, handler) => {
      try {
        GM_registerMenuCommand(label, handler);
      } catch {
        // Menu registration is optional; core input still works without it.
      }
    },
  });
  controller.ready.catch((err: unknown) => {
    console.error('[manga-tag-ime] failed to load tag database', err);
  });
})();
