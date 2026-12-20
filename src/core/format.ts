import type { CandidateVariant, FormatMode, Tag } from './types';

/**
 * E-Hentai / ExHentai search syntax:
 *   single word:  f:milf$
 *   multi word:   f:"big breasts$"
 *   exclusion:    -f:"big breasts$"
 * `$` is placed inside the quotes, matching EhSyringe's official formatter.
 */
export function formatEhentaiTag(tag: Pick<Tag, 'nsAbbr' | 'en'>, exclude = false): string {
  const key = tag.en.toLowerCase();
  const body = /\s/.test(key) ? `"${key}$"` : `${key}$`;
  return `${exclude ? '-' : ''}${tag.nsAbbr}:${body}`;
}

export function formatTag(tag: Tag, mode: FormatMode, exclude = false, variant?: CandidateVariant): string {
  if (mode === 'eh') return formatEhentaiTag(tag, exclude);
  if (mode === 'zh') return tag.zhPrimary;
  // Generic sites get a full gender prefix only on the gender rows of a male/female twin.
  if (variant === 'neutral') return tag.en;
  if (variant === 'female' || variant === 'male') return `${variant}:${tag.en}`;
  return tag.pairedGender ? `${tag.ns}:${tag.en}` : tag.en;
}

export interface TokenRange {
  start: number;
  end: number;
  text: string;
}

const TOKEN_BOUNDARY = /[\s,，;；]/;

/**
 * Returns the text under/just before the caret that should be replaced.
 * A non-collapsed selection is used as-is; otherwise we scan back to a separator.
 */
export function getActiveToken(value: string, selectionStart: number, selectionEnd: number): TokenRange {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(0, Math.min(selectionEnd, value.length));
  if (end > start) {
    return { start, end, text: value.slice(start, end) };
  }
  let tokenStart = start;
  while (tokenStart > 0 && !TOKEN_BOUNDARY.test(value[tokenStart - 1])) tokenStart--;
  return { start: tokenStart, end: start, text: value.slice(tokenStart, start) };
}

export interface ReplacementResult {
  value: string;
  caret: number;
}

export function buildReplacement(value: string, token: TokenRange, replacement: string): ReplacementResult {
  let before = value.slice(0, token.start);
  const after = value.slice(token.end);

  if (before && !/\s$/.test(before)) before += ' ';
  const nextIsPunctuation = /^[,，;；、]/.test(after);
  if (nextIsPunctuation) {
    return { value: before + replacement + after, caret: before.length + replacement.length };
  }
  const afterTrimmed = after.replace(/^\s+/, '');
  const result = `${before}${replacement} `;
  return { value: result + afterTrimmed, caret: result.length };
}

export function isDuplicateTag(value: string, formatted: string): boolean {
  const compact = value.replace(/\s+/g, ' ').trim();
  if (!compact) return false;
  if (compact.includes(formatted)) return true;
  if (formatted.startsWith('-')) {
    return compact.split(' ').includes(formatted);
  }
  return false;
}

export function modeDescription(mode: FormatMode): string {
  if (mode === 'eh') return 'E-Hentai 原生标签';
  if (mode === 'zh') return '中文规范名';
  return '通用英文';
}
