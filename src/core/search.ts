import { normalizeText } from './db';
import type { Tag, TagDatabase } from './types';

export interface SearchResult {
  tag: Tag;
  score: number;
  matchStart: number;
  matchEnd: number;
  matchedIn: 'zh' | 'en';
}

export interface SearchOptions {
  limit?: number;
  namespace?: string;
}

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

export function hasChinese(text: string): boolean {
  return CJK_RE.test(text);
}

export function minQueryLength(query: string): number {
  return hasChinese(query) ? 1 : 2;
}

function zhMatchScore(lower: string, q: string): { score: number; index: number } | null {
  if (lower === q) return { score: 1000, index: 0 };
  const idx = lower.indexOf(q);
  if (idx < 0) return null;
  if (idx === 0) return { score: 820 - Math.min(lower.length, 40), index: idx };
  return { score: 610 - Math.min(idx, 60) - Math.min(lower.length, 40) * 0.2, index: idx };
}

function enMatchScore(lower: string, q: string): { score: number; index: number } | null {
  if (lower === q) return { score: 530, index: 0 };
  const idx = lower.indexOf(q);
  if (idx < 0) return null;
  if (idx === 0) return { score: 475 - Math.min(lower.length, 40), index: idx };
  return { score: 330 - Math.min(idx, 60) - Math.min(lower.length, 40) * 0.2, index: idx };
}

export function searchTags(db: TagDatabase, rawQuery: string, options: SearchOptions = {}): SearchResult[] {
  const q = normalizeText(rawQuery);
  const limit = options.limit ?? 30;
  if (q.length < minQueryLength(q)) return [];

  const results: SearchResult[] = [];
  for (const tag of db.tags) {
    if (options.namespace && tag.ns !== options.namespace) continue;

    let bestZh: { score: number; index: number } | null = null;
    for (const candidate of [tag.zhLower, ...tag.aliasLower]) {
      const m = zhMatchScore(candidate, q);
      if (m && (!bestZh || m.score > bestZh.score)) bestZh = m;
    }

    let bestEn: { score: number; index: number } | null = null;
    const mEn = enMatchScore(tag.enLower, q);
    if (mEn) bestEn = mEn;

    let matchedIn: 'zh' | 'en';
    let base: number;
    let index: number;
    if (bestZh && (!bestEn || bestZh.score >= bestEn.score)) {
      matchedIn = 'zh';
      base = bestZh.score;
      const indexInZh = tag.zhLower.indexOf(q);
      index = indexInZh >= 0 ? indexInZh : bestZh.index;
    } else if (bestEn) {
      matchedIn = 'en';
      base = bestEn.score;
      index = Math.max(0, tag.enLower.indexOf(q));
    } else {
      continue;
    }

    const lengthBonus = Math.max(0, 14 - tag.zh.length) * 0.6;
    const score = base + tag.weight * 4 + lengthBonus;
    results.push({
      tag,
      score,
      matchStart: index,
      matchEnd: index + q.length,
      matchedIn,
    });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.tag.zh.length !== b.tag.zh.length) return a.tag.zh.length - b.tag.zh.length;
    if (a.tag.nsIndex !== b.tag.nsIndex) return a.tag.nsIndex - b.tag.nsIndex;
    return a.tag.en.localeCompare(b.tag.en);
  });

  return results.slice(0, Math.max(0, limit));
}
