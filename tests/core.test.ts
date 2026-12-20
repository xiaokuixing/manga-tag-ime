import { describe, expect, it } from 'vitest';
import { EMBEDDED_SNAPSHOT } from '../src/generated/snapshot';
import { buildDatabase, loadSnapshot, normalizeText, splitZhAliases } from '../src/core/db';
import { buildCandidates } from '../src/core/candidates';
import { NAMESPACES } from '../src/core/upstream';
import { searchTags } from '../src/core/search';
import {
  buildReplacement,
  formatEhentaiTag,
  formatTag,
  getActiveToken,
  isDuplicateTag,
} from '../src/core/format';
import type { SnapshotEnvelope, Tag } from '../src/core/types';

function tag(partial: Partial<Tag> & Pick<Tag, 'nsAbbr' | 'en' | 'zhPrimary'>): Tag {
  const zh = partial.zh ?? partial.zhPrimary;
  return {
    ns: partial.ns ?? 'female',
    nsAbbr: partial.nsAbbr,
    nsZh: partial.nsZh ?? '女性',
    nsIndex: partial.nsIndex ?? 0,
    weight: partial.weight ?? 9,
    en: partial.en,
    enLower: normalizeText(partial.en),
    zh,
    zhLower: normalizeText(zh),
    zhPrimary: partial.zhPrimary,
    aliases: partial.aliases ?? [partial.zhPrimary],
    aliasLower: (partial.aliases ?? [partial.zhPrimary]).map(normalizeText),
    pairedGender: partial.pairedGender ?? false,
  };
}

describe('embedded snapshot', () => {
  it('matches upstream counts and only contains searchable namespaces', async () => {
    const loaded = await loadSnapshot(EMBEDDED_SNAPSHOT as unknown as SnapshotEnvelope);
    expect(loaded.tagCount).toBe(45253);
    expect(loaded.db.namespaces).toHaveLength(11);
    expect(loaded.db.namespaces).toEqual(NAMESPACES);
    const ids = new Set(loaded.db.namespaces.map((ns) => ns.id));
    for (const skipped of ['rows', 'reclass', 'temp']) expect(ids.has(skipped)).toBe(false);
    expect(loaded.db.tags.every((t) => t.en && t.zh && t.nsAbbr)).toBe(true);
    expect(loaded.db.tags.filter((t) => t.pairedGender)).toHaveLength(978);
    expect(loaded.db.tags.find((t) => t.ns === 'male' && t.en === 'big breasts')?.pairedGender).toBe(true);
    expect(loaded.db.tags.find((t) => t.ns === 'female' && t.en === 'milf')?.pairedGender).toBe(false);
    expect(loaded.source.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(loaded.source.license).toBe('CC BY-NC-SA 3.0');
  });
});

describe('tag search', () => {
  it('prefers the exact Chinese name for 巨乳', async () => {
    const { db } = await loadSnapshot(EMBEDDED_SNAPSHOT as unknown as SnapshotEnvelope);
    const results = searchTags(db, '巨乳');
    expect(results[0]?.tag.en).toBe('big breasts');
    expect(results[0]?.tag.ns).toBe('female');
    expect(results[0]?.tag.zh).toContain('巨乳');
    expect(results[0]?.matchedIn).toBe('zh');
  });

  it('supports English queries and keeps results bounded', async () => {
    const { db } = await loadSnapshot(EMBEDDED_SNAPSHOT as unknown as SnapshotEnvelope);
    const results = searchTags(db, 'big bre', { limit: 10 });
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(10);
    expect(results.some((r) => r.tag.en === 'big breasts')).toBe(true);
  });

  it('rejects too-short ASCII but accepts one Chinese character', async () => {
    const { db } = await loadSnapshot(EMBEDDED_SNAPSHOT as unknown as SnapshotEnvelope);
    expect(searchTags(db, 'a')).toEqual([]);
    expect(searchTags(db, '巨').length).toBeGreaterThan(0);
  });

  it('splits aliases and still matches a non-primary alias', () => {
    const { primary, aliases } = splitZhAliases('巨乳；爆乳;大胸');
    expect(primary).toBe('巨乳');
    expect(aliases).toEqual(['巨乳', '爆乳', '大胸']);
    const db = buildDatabase({
      namespaces: [{ id: 'female', abbr: 'f', zh: '女性', weight: 9 }],
      tags: [[0, 'big breasts', '巨乳；爆乳']],
    });
    expect(searchTags(db, '爆乳')[0]?.tag.en).toBe('big breasts');
  });

  it('marks only same-English male/female twins as pairedGender', () => {
    const db = buildDatabase({
      namespaces: [
        { id: 'female', abbr: 'f', zh: '女性', weight: 9 },
        { id: 'male', abbr: 'm', zh: '男性', weight: 8.5 },
        { id: 'other', abbr: 'o', zh: '其他', weight: 10 },
      ],
      tags: [
        [0, 'glasses', '眼镜'],
        [1, 'glasses', '眼镜'],
        [0, 'milf', '熟女'],
        [2, 'glasses', '眼镜'],
      ],
    });
    const find = (ns: string, en: string) => db.tags.find((t) => t.ns === ns && t.en === en);
    expect(find('female', 'glasses')?.pairedGender).toBe(true);
    expect(find('male', 'glasses')?.pairedGender).toBe(true);
    expect(find('female', 'milf')?.pairedGender).toBe(false);
    expect(find('other', 'glasses')?.pairedGender).toBe(false);
  });
});

describe('candidate expansion', () => {
  const namespaces = [
    { id: 'female', abbr: 'f', zh: '女性', weight: 9 },
    { id: 'male', abbr: 'm', zh: '男性', weight: 8.5 },
  ];
  const db = buildDatabase({
    namespaces,
    tags: [
      [0, 'big breasts', '巨乳'],
      [1, 'big breasts', '巨乳'],
      [0, 'milf', '熟女'],
    ],
  });

  it('shows neutral, female and male rows for a twin in generic English mode', () => {
    const rows = buildCandidates(db, '巨乳', 'en');
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.variant)).toEqual(['neutral', 'female', 'male']);
    expect(rows.map((r) => r.displayZh)).toEqual(['巨乳', '女性巨乳', '男性巨乳']);
    expect(rows.map((r) => r.displayEn)).toEqual(['big breasts', 'female:big breasts', 'male:big breasts']);
    expect(rows.map((r) => r.badgeLabel)).toEqual(['通用', '女性', '男性']);
    expect(rows.map((r) => r.badgeClass)).toEqual(['any', 'female', 'male']);
    expect(rows.map((r) => r.matchedIn)).toEqual(['zh', 'zh', 'zh']);
    expect(rows.map((r) => [r.matchStart, r.matchEnd])).toEqual([
      [0, 2],
      [2, 4],
      [2, 4],
    ]);

    expect(formatTag(rows[0].tag, 'en', false, rows[0].variant)).toBe('big breasts');
    expect(formatTag(rows[1].tag, 'en', false, rows[1].variant)).toBe('female:big breasts');
    expect(formatTag(rows[2].tag, 'en', false, rows[2].variant)).toBe('male:big breasts');
  });

  it('shifts English match highlights past the gender prefix', () => {
    const rows = buildCandidates(db, 'big bre', 'en');
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.matchedIn)).toEqual(['en', 'en', 'en']);
    expect(rows.map((r) => [r.matchStart, r.matchEnd])).toEqual([
      [0, 7],
      [7, 14],
      [5, 12],
    ]);
  });

  it('keeps an unpaired tag as a single bare-English row', () => {
    const rows = buildCandidates(db, '熟女', 'en');
    expect(rows).toHaveLength(1);
    expect(rows[0].variant).toBeUndefined();
    expect(rows[0].displayZh).toBe('熟女');
    expect(rows[0].displayEn).toBe('milf');
    expect(formatTag(rows[0].tag, 'en', false, rows[0].variant)).toBe('milf');
  });

  it('completes the triplet even when the query only hits one twin', () => {
    const aliasDb = buildDatabase({
      namespaces,
      tags: [
        [0, 'glasses', '眼镜；护目镜'],
        [1, 'glasses', '眼镜'],
      ],
    });
    const rows = buildCandidates(aliasDb, '护目镜', 'en');
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.variant)).toEqual(['neutral', 'female', 'male']);
    expect(rows[1].displayZh).toContain('护目镜');
    expect(rows[2].displayZh).toBe('男性眼镜');
    expect(rows[1].matchStart).toBeGreaterThanOrEqual(2);
    expect(rows[2].matchStart).toBe(-1);
  });

  it('never cuts a male/female triplet at the result limit', () => {
    const many = buildDatabase({
      namespaces,
      tags: [
        [0, 'tag a', '测试甲'],
        [1, 'tag a', '测试甲'],
        [0, 'tag b', '测试乙'],
        [1, 'tag b', '测试乙'],
      ],
    });
    const rows = buildCandidates(many, '测', 'en', 5);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.variant)).toEqual(['neutral', 'female', 'male']);
  });

  it('keeps one row per tag in E-Hentai and Chinese modes', () => {
    const eh = buildCandidates(db, '巨乳', 'eh');
    expect(eh).toHaveLength(2);
    expect(eh.map((r) => r.variant)).toEqual([undefined, undefined]);
    expect(eh.map((r) => r.displayZh)).toEqual(['巨乳', '巨乳']);

    const zh = buildCandidates(db, '巨乳', 'zh');
    expect(zh).toHaveLength(2);
    expect(zh.map((r) => r.variant)).toEqual([undefined, undefined]);
    expect(zh.map((r) => formatTag(r.tag, 'zh', false, r.variant))).toEqual(['巨乳', '巨乳']);
  });
});

describe('query formatting', () => {
  const single = tag({ nsAbbr: 'f', en: 'milf', zhPrimary: '熟女' });
  const multi = tag({ nsAbbr: 'f', en: 'big breasts', zhPrimary: '巨乳' });
  const character = tag({ nsAbbr: 'c', en: 'sakura', zhPrimary: '樱', ns: 'character', nsZh: '角色', weight: 4 });
  const aliased = tag({ nsAbbr: 'f', en: 'example', zhPrimary: '主名', zh: '主名;别名', aliases: ['主名', '别名'] });
  const pairedFemale = tag({
    ns: 'female',
    nsAbbr: 'f',
    nsZh: '女性',
    en: 'big breasts',
    zhPrimary: '巨乳',
    pairedGender: true,
  });
  const pairedMale = tag({
    ns: 'male',
    nsAbbr: 'm',
    nsZh: '男性',
    en: 'big breasts',
    zhPrimary: '巨乳',
    weight: 8.5,
    pairedGender: true,
  });

  it('builds E-Hentai exact terms', () => {
    expect(formatEhentaiTag(single)).toBe('f:milf$');
    expect(formatEhentaiTag(multi)).toBe('f:"big breasts$"');
    expect(formatEhentaiTag(multi, true)).toBe('-f:"big breasts$"');
    expect(formatEhentaiTag(character)).toBe('c:sakura$');
  });

  it('builds generic English and canonical Chinese forms', () => {
    expect(formatTag(multi, 'en')).toBe('big breasts');
    expect(formatTag(multi, 'zh')).toBe('巨乳');
    expect(formatTag(aliased, 'zh')).toBe('主名');
  });

  it('prefixes only male/female twins in generic English mode', () => {
    expect(formatTag(pairedFemale, 'en')).toBe('female:big breasts');
    expect(formatTag(pairedMale, 'en')).toBe('male:big breasts');
    expect(formatTag(single, 'en')).toBe('milf');
    expect(formatTag(pairedFemale, 'zh')).toBe('巨乳');
    expect(formatTag(pairedMale, 'zh')).toBe('巨乳');
  });

  it('keeps E-Hentai shorthand for paired tags', () => {
    expect(formatTag(pairedFemale, 'eh')).toBe('f:"big breasts$"');
    expect(formatTag(pairedMale, 'eh')).toBe('m:"big breasts$"');
    expect(formatTag(pairedFemale, 'eh', true)).toBe('-f:"big breasts$"');
  });

  it('finds the token at the caret and replaces only that token', () => {
    const token = getActiveToken('abc 巨乳', 6, 6);
    expect(token).toEqual({ start: 4, end: 6, text: '巨乳' });
    const result = buildReplacement('abc 巨乳', token, 'f:"big breasts$"');
    expect(result.value).toBe('abc f:"big breasts$" ');
    expect(result.caret).toBe(result.value.length);
  });

  it('replaces a selected range and normalizes surrounding spaces', () => {
    const token = getActiveToken('巨乳  女仆', 0, 2);
    const result = buildReplacement('巨乳  女仆', token, 'f:"big breasts$"');
    expect(result.value).toBe('f:"big breasts$" 女仆');
  });

  it('does not add a trailing space before punctuation', () => {
    const token = getActiveToken('巨乳，女仆', 0, 2);
    expect(token.text).toBe('巨乳');
    expect(buildReplacement('巨乳，女仆', token, 'big breasts').value).toBe('big breasts，女仆');
  });

  it('detects duplicates in a query', () => {
    expect(isDuplicateTag('f:milf$ f:"big breasts$" ', 'f:"big breasts$"')).toBe(true);
    expect(isDuplicateTag('f:milf$ ', 'f:"big breasts$"')).toBe(false);
  });
});
