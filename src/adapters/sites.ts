import type { FormatMode, SiteMode } from '../core/types';

export type TextInput = HTMLInputElement | HTMLTextAreaElement;

export function isEhentaiHost(hostname: string): boolean {
  return /(^|\.)(e-hentai|exhentai)\.org$/i.test(hostname);
}

export function isChineseKeywordSite(hostname: string): boolean {
  return /(^|\.)(jmcomic\d*|18comic\d*)\./i.test(hostname) || /(^|\.)qy0\.ru$/i.test(hostname);
}

export function defaultFormatForHost(hostname: string): FormatMode {
  if (isEhentaiHost(hostname)) return 'eh';
  if (isChineseKeywordSite(hostname)) return 'zh';
  return 'en';
}

export function resolveSiteMode(hostname: string, override?: SiteMode): FormatMode | 'off' {
  const mode = override ?? 'auto';
  if (mode === 'off') return 'off';
  if (mode === 'auto') return defaultFormatForHost(hostname);
  return mode;
}

export function isSiteMode(value: unknown): value is SiteMode {
  return value === 'auto' || value === 'eh' || value === 'en' || value === 'zh' || value === 'off';
}

const SEARCH_WORD_RE = /(search|搜|検索|find|关键词|關鍵字|keyword)/i;
const SEARCH_TOKEN_RE = /(^|[\s_-])(q|wd|kw|word|query)([\s_-]|$)/i;
const NEGATIVE_RE = /(password|passwd|login|signin|signup|register|email|captcha|comment|review|newsletter|coupon|invite|username|nickname|account)/i;
const FORM_SEARCH_RE = /(search|search\.php|[?&](q|wd|keyword)=|\/so\/)/i;

function semanticText(el: Element): string {
  return [
    el.getAttribute('name'),
    el.id,
    el.getAttribute('placeholder'),
    el.getAttribute('aria-label'),
    el.getAttribute('title'),
  ]
    .filter(Boolean)
    .join(' ');
}

export function isTextInput(el: unknown): el is TextInput {
  if (!el || typeof el !== 'object') return false;
  const tag = (el as Element).tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

/**
 * Heuristic used only when a search-like input receives Chinese text.
 * A false positive costs one popover; a false negative costs the feature on that site.
 */
export function isSearchInput(el: Element): el is TextInput {
  if (!el || !isTextInput(el)) return false;
  if (el.disabled || el.readOnly) return false;
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
  if (el.closest('[data-mti-ui]')) return false;

  if (el.tagName === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (type !== 'text' && type !== 'search') return false;
  }

  const semantic = semanticText(el);
  if (NEGATIVE_RE.test(semantic) && el.getAttribute('type') !== 'search' && el.getAttribute('role') !== 'searchbox') {
    return false;
  }

  if (el.getAttribute('type') === 'search' || el.getAttribute('role') === 'searchbox') return true;

  const own = [semantic, el.getAttribute('class')].filter(Boolean).join(' ');
  if (SEARCH_WORD_RE.test(own) || SEARCH_TOKEN_RE.test(own)) return true;

  const form = el.closest('form');
  const action = form?.getAttribute('action') ?? '';
  if (action && FORM_SEARCH_RE.test(action)) return true;
  if (form) {
    for (const control of form.querySelectorAll('button, input[type="submit"], input[type="button"]')) {
      const controlText = [
        control.textContent,
        control.getAttribute('value'),
        control.getAttribute('aria-label'),
        control.getAttribute('title'),
        control.getAttribute('class'),
      ]
        .filter(Boolean)
        .join(' ');
      if (SEARCH_WORD_RE.test(controlText) || SEARCH_TOKEN_RE.test(controlText)) return true;
    }
  }
  if (el.closest('[role="search"]')) return true;
  const formRole = form?.getAttribute('role');
  if (formRole === 'search') return true;

  return false;
}

export function eventInputFrom(event: Event): TextInput | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  const first = path[0] ?? event.target;
  return isTextInput(first) ? first : null;
}
