import { normalizeText } from './db';
import { searchTags, type SearchResult } from './search';
import type { CandidateVariant, FormatMode, Tag, TagDatabase } from './types';

export interface Candidate {
  tag: Tag;
  /** Present only for male/female twins expanded in generic English mode. */
  variant?: CandidateVariant;
  displayZh: string;
  displayEn: string;
  badgeLabel: string;
  badgeClass: string;
  score: number;
  matchedIn: 'zh' | 'en';
  matchStart: number;
  matchEnd: number;
}

interface GenderPair {
  female?: Tag;
  male?: Tag;
}

const pairIndexCache = new WeakMap<TagDatabase, Map<string, GenderPair>>();

function getPairIndex(db: TagDatabase): Map<string, GenderPair> {
  const cached = pairIndexCache.get(db);
  if (cached) return cached;
  const index = new Map<string, GenderPair>();
  for (const tag of db.tags) {
    if (!tag.pairedGender) continue;
    let pair = index.get(tag.enLower);
    if (!pair) {
      pair = {};
      index.set(tag.enLower, pair);
    }
    if (tag.ns === 'female') pair.female = tag;
    else if (tag.ns === 'male') pair.male = tag;
  }
  pairIndexCache.set(db, index);
  return index;
}

function locate(q: string, lower: string): { start: number; end: number } | null {
  if (!q) return null;
  const index = lower.indexOf(q);
  return index >= 0 ? { start: index, end: index + q.length } : null;
}

function makeCandidate(
  tag: Tag,
  variant: CandidateVariant | undefined,
  displayZh: string,
  displayEn: string,
  badgeLabel: string,
  badgeClass: string,
  score: number,
  query: string,
  preferred: 'zh' | 'en',
): Candidate {
  const prefixZh = displayZh.length - tag.zh.length;
  const prefixEn = displayEn.length - tag.en.length;
  let matchedIn = preferred;
  let range: { start: number; end: number } | null = null;
  if (matchedIn === 'zh') {
    range = locate(query, tag.zhLower);
    if (range) {
      range = { start: range.start + prefixZh, end: range.end + prefixZh };
    }
  } else {
    range = locate(query, tag.enLower);
    if (range) {
      range = { start: range.start + prefixEn, end: range.end + prefixEn };
    }
  }
  if (!range) {
    matchedIn = preferred === 'zh' ? 'en' : 'zh';
    if (matchedIn === 'zh') {
      range = locate(query, tag.zhLower);
      if (range) {
        range = { start: range.start + prefixZh, end: range.end + prefixZh };
      }
    } else {
      range = locate(query, tag.enLower);
      if (range) {
        range = { start: range.start + prefixEn, end: range.end + prefixEn };
      }
    }
  }
  return {
    tag,
    variant,
    displayZh,
    displayEn,
    badgeLabel,
    badgeClass,
    score,
    matchedIn,
    matchStart: range ? range.start : -1,
    matchEnd: range ? range.end : -1,
  };
}

function fromResult(tag: Tag, result: SearchResult, query: string): Candidate {
  return makeCandidate(
    tag,
    undefined,
    tag.zh,
    tag.en,
    tag.nsZh,
    tag.ns,
    result.score,
    query,
    result.matchedIn,
  );
}

/**
 * Turns raw tag matches into rows shown in the popover.
 * In generic English mode a same-name male/female pair becomes three rows:
 * neutral "xxx", "女性xxx" and "男性xxx". Other modes keep one row per tag.
 */
export function buildCandidates(
  db: TagDatabase,
  rawQuery: string,
  mode: FormatMode,
  limit = 30,
): Candidate[] {
  const max = Math.max(0, limit);
  if (max === 0) return [];
  const query = normalizeText(rawQuery);
  if (!query) return [];

  if (mode !== 'en') {
    return searchTags(db, rawQuery, { limit: max }).map((result) => fromResult(result.tag, result, query));
  }

  // Fetch extra raw matches so expanding a pair into three rows does not cut the list short.
  const raw = searchTags(db, rawQuery, { limit: Math.max(90, max * 3) });
  const pairIndex = getPairIndex(db);
  const seenPairs = new Set<string>();
  const out: Candidate[] = [];

  for (const result of raw) {
    if (out.length >= max) break;
    const tag = result.tag;
    if (!tag.pairedGender) {
      out.push(fromResult(tag, result, query));
      continue;
    }

    const key = tag.enLower;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);

    const pair = pairIndex.get(key);
    const female = pair?.female ?? (tag.ns === 'female' ? tag : undefined);
    const male = pair?.male ?? (tag.ns === 'male' ? tag : undefined);
    const neutralTag = female ?? male ?? tag;
    const groupSize = (female ? 1 : 0) + (male ? 1 : 0) + 1;
    if (out.length + groupSize > max) break;

    out.push(
      makeCandidate(
        neutralTag,
        'neutral',
        neutralTag.zh,
        neutralTag.en,
        '通用',
        'any',
        result.score,
        query,
        result.matchedIn,
      ),
    );
    if (female) {
      out.push(
        makeCandidate(
          female,
          'female',
          `女性${female.zh}`,
          `female:${female.en}`,
          female.nsZh,
          female.ns,
          result.score,
          query,
          result.matchedIn,
        ),
      );
    }
    if (male) {
      out.push(
        makeCandidate(
          male,
          'male',
          `男性${male.zh}`,
          `male:${male.en}`,
          male.nsZh,
          male.ns,
          result.score,
          query,
          result.matchedIn,
        ),
      );
    }
  }

  return out;
}
