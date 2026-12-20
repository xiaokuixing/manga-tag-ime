import { gzipSync, strToU8 } from 'fflate';
import type { NamespaceDef, SnapshotEnvelope, SnapshotPayload, SourceMeta } from './types';

export const UPSTREAM_URLS = [
  'https://raw.githubusercontent.com/EhTagTranslation/Database/release/db.text.json',
  'https://cdn.jsdelivr.net/gh/EhTagTranslation/Database@release/db.text.json',
];

export const UPSTREAM_REPO = 'https://github.com/EhTagTranslation/Database';
export const DATA_LICENSE = 'CC BY-NC-SA 3.0';
export const MIN_UPSTREAM_TAGS = 40_000;
export const SNAPSHOT_FORMAT = 1 as const;

// Keep in sync with scripts/sync-tags.mjs (a unit test asserts equality with the embedded snapshot).
export const NAMESPACES: NamespaceDef[] = [
  { id: 'other', abbr: 'o', zh: '其他', weight: 10 },
  { id: 'female', abbr: 'f', zh: '女性', weight: 9 },
  { id: 'male', abbr: 'm', zh: '男性', weight: 8.5 },
  { id: 'mixed', abbr: 'x', zh: '混合', weight: 8 },
  { id: 'location', abbr: 'loc', zh: '地点', weight: 7.5 },
  { id: 'language', abbr: 'l', zh: '语言', weight: 6 },
  { id: 'parody', abbr: 'p', zh: '原作', weight: 4.5 },
  { id: 'character', abbr: 'c', zh: '角色', weight: 4 },
  { id: 'artist', abbr: 'a', zh: '作者', weight: 3 },
  { id: 'group', abbr: 'g', zh: '社团', weight: 2.5 },
  { id: 'cosplayer', abbr: 'cos', zh: 'Coser', weight: 2.4 },
];

const SKIPPED = new Set(['rows', 'reclass', 'temp']);

export interface UpstreamNamespace {
  namespace?: string;
  data?: Record<string, { name?: string } | undefined>;
}

export interface UpstreamDb {
  version: number;
  head?: { sha?: string; [key: string]: unknown };
  data: UpstreamNamespace[];
}

export interface CompactResult {
  payload: SnapshotPayload;
  tagCount: number;
  namespaceCounts: Record<string, number>;
  sha: string;
}

export function isUpstreamDb(value: unknown): value is UpstreamDb {
  if (!value || typeof value !== 'object') return false;
  const v = value as UpstreamDb;
  if (v.version !== 7 || !Array.isArray(v.data)) return false;
  let hasSearchable = false;
  for (const ns of v.data) {
    if (!ns || typeof ns !== 'object' || typeof ns.namespace !== 'string') return false;
    if (ns.data !== undefined && (ns.data === null || typeof ns.data !== 'object')) return false;
    if (NAMESPACES.some((n) => n.id === ns.namespace)) hasSearchable = true;
  }
  return hasSearchable;
}

export function compactUpstream(db: UpstreamDb): CompactResult {
  if (!isUpstreamDb(db)) throw new Error('Unexpected tag database schema');
  const nsIndex = new Map(NAMESPACES.map((ns, i) => [ns.id, i]));
  const namespaceCounts: Record<string, number> = {};
  const tags: Array<[number, string, string]> = [];
  const seen = new Set<string>();

  for (const ns of db.data) {
    if (!ns.namespace || SKIPPED.has(ns.namespace)) continue;
    const idx = nsIndex.get(ns.namespace);
    if (idx === undefined) continue;
    namespaceCounts[ns.namespace] = 0;
    for (const [rawEn, value] of Object.entries(ns.data || {})) {
      const en = String(rawEn).trim().toLowerCase();
      const zh = String(value?.name ?? '').replace(/\s+/g, ' ').trim();
      if (!en || !zh) continue;
      const key = `${idx}\u0000${en}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push([idx, en, zh]);
      namespaceCounts[ns.namespace] += 1;
    }
  }

  if (tags.length < MIN_UPSTREAM_TAGS) {
    throw new Error(`Upstream contains only ${tags.length} usable tags`);
  }

  return {
    payload: { namespaces: NAMESPACES.map((ns) => ({ ...ns })), tags },
    tagCount: tags.length,
    namespaceCounts,
    sha: typeof db.head?.sha === 'string' ? db.head.sha : '',
  };
}

export async function gzipToBase64(text: string): Promise<string> {
  const gz = gzipSync(strToU8(text), { level: 6 });
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < gz.length; i += chunk) {
    binary += String.fromCharCode(...gz.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function buildUpdatedEnvelope(
  db: UpstreamDb,
  options: { fetchedFrom: string; previous?: SourceMeta | null; now?: Date },
): Promise<{ envelope: SnapshotEnvelope; payload: SnapshotPayload }> {
  const compact = compactUpstream(db);
  const gzBase64 = await gzipToBase64(JSON.stringify(compact.payload));
  return {
    envelope: {
      format: SNAPSHOT_FORMAT,
      source: {
        repo: UPSTREAM_REPO,
        branch: 'release',
        sha: compact.sha,
        license: DATA_LICENSE,
        upstreamVersion: db.version,
        fetchedAt: (options.now ?? new Date()).toISOString(),
        fetchedFrom: options.fetchedFrom,
      },
      tagCount: compact.tagCount,
      namespaceCounts: compact.namespaceCounts,
      payloadGzBase64: gzBase64,
    },
    payload: compact.payload,
  };
}

export function isSnapshotEnvelope(value: unknown): value is SnapshotEnvelope {
  if (!value || typeof value !== 'object') return false;
  const v = value as SnapshotEnvelope;
  return (
    v.format === SNAPSHOT_FORMAT &&
    typeof v.payloadGzBase64 === 'string' &&
    v.payloadGzBase64.length > 100 &&
    !!v.source &&
    typeof v.source === 'object' &&
    typeof v.source.fetchedAt === 'string' &&
    typeof v.source.sha === 'string'
  );
}

export function isNewerSnapshot(candidate: SourceMeta, current: SourceMeta): boolean {
  const a = Date.parse(candidate.fetchedAt);
  const b = Date.parse(current.fetchedAt);
  if (!Number.isFinite(a)) return false;
  if (!Number.isFinite(b)) return true;
  if (a !== b) return a > b;
  return candidate.sha !== current.sha;
}
