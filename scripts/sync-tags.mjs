import { gzipSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const cacheFile = path.join(dataDir, 'db.text.json');
const outFile = path.join(root, 'src/generated/snapshot.ts');
const metaFile = path.join(dataDir, 'snapshot-meta.json');

const UPSTREAM = {
  repo: 'https://github.com/EhTagTranslation/Database',
  branch: 'release',
  rawUrl: 'https://raw.githubusercontent.com/EhTagTranslation/Database/release/db.text.json',
  mirrorUrl: 'https://cdn.jsdelivr.net/gh/EhTagTranslation/Database@release/db.text.json',
  license: 'CC BY-NC-SA 3.0',
};

// Order matters: it is the coarse priority used when scores are otherwise equal.
const NAMESPACES = [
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
const ALLOWED = new Set(NAMESPACES.map((ns) => ns.id));
const MIN_TAGS = 40_000;

const offline = process.argv.includes('--offline');

async function fetchWithTimeout(url, timeoutMs = 45_000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'manga-tag-ime-sync/1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchUpstream() {
  const errors = [];
  for (const url of [UPSTREAM.rawUrl, UPSTREAM.mirrorUrl, UPSTREAM.rawUrl]) {
    try {
      console.log(`Fetching ${url}`);
      const text = await fetchWithTimeout(url);
      const db = JSON.parse(text);
      return { db, text, from: url };
    } catch (err) {
      errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(errors.join('\n'));
}

function isValidDb(db) {
  return (
    db &&
    typeof db === 'object' &&
    db.version === 7 &&
    Array.isArray(db.data) &&
    db.data.every(
      (ns) =>
        ns &&
        typeof ns.namespace === 'string' &&
        (ns.data === undefined || (typeof ns.data === 'object' && ns.data !== null)),
    )
  );
}

let db;
let sourceText = '';
let fetchedFrom = 'cache';

if (!offline) {
  try {
    const result = await fetchUpstream();
    if (!isValidDb(result.db)) throw new Error('Upstream JSON failed schema check');
    db = result.db;
    sourceText = result.text;
    fetchedFrom = result.from;
    await mkdir(dataDir, { recursive: true });
    await writeFile(cacheFile, sourceText, 'utf8');
  } catch (err) {
    console.warn(`Upstream fetch failed, trying local cache.\n${err instanceof Error ? err.message : err}`);
  }
}

if (!db) {
  try {
    sourceText = await readFile(cacheFile, 'utf8');
    db = JSON.parse(sourceText);
    fetchedFrom = 'cache';
  } catch {
    console.error('No usable upstream data and no cached data/db.text.json. Aborting.');
    process.exit(1);
  }
}

if (!isValidDb(db)) {
  console.error('Tag database failed schema check. Aborting.');
  process.exit(1);
}

const nsIndex = new Map(NAMESPACES.map((ns, i) => [ns.id, i]));
const tags = [];
const counts = {};
const seen = new Set();

for (const ns of db.data) {
  if (SKIPPED.has(ns.namespace) || !ALLOWED.has(ns.namespace)) continue;
  const idx = nsIndex.get(ns.namespace);
  counts[ns.namespace] = 0;
  for (const [rawEn, value] of Object.entries(ns.data || {})) {
    const en = String(rawEn).trim().toLowerCase();
    const zh = String(value?.name ?? '').replace(/\s+/g, ' ').trim();
    if (!en || !zh) continue;
    const key = `${idx}\u0000${en}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push([idx, en, zh]);
    counts[ns.namespace] += 1;
  }
}

if (tags.length < MIN_TAGS) {
  console.error(`Only ${tags.length} tags after filtering (expected >= ${MIN_TAGS}). Aborting.`);
  process.exit(1);
}

const sha = typeof db.head?.sha === 'string' ? db.head.sha : '';
const payload = { namespaces: NAMESPACES, tags };
const gz = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
const gzBase64 = gz.toString('base64');

const meta = {
  format: 1,
  source: {
    repo: UPSTREAM.repo,
    branch: UPSTREAM.branch,
    sha,
    license: UPSTREAM.license,
    upstreamVersion: db.version,
    fetchedAt: new Date().toISOString(),
    fetchedFrom,
  },
  tagCount: tags.length,
  namespaceCounts: counts,
  compressedBytes: gz.length,
};

const ts = `// AUTO-GENERATED by scripts/sync-tags.mjs. Do not edit by hand.
// Tag data: ${UPSTREAM.repo} (${UPSTREAM.branch}) @ ${sha || 'unknown'} · ${UPSTREAM.license}
export const EMBEDDED_SNAPSHOT = {
  format: 1,
  source: ${JSON.stringify(meta.source)},
  tagCount: ${meta.tagCount},
  namespaceCounts: ${JSON.stringify(meta.namespaceCounts)},
  payloadGzBase64: ${JSON.stringify(gzBase64)},
} as const;
`;

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, ts, 'utf8');
await writeFile(metaFile, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

console.log(`Fetched from: ${fetchedFrom}`);
console.log(`Tags: ${tags.length} · namespaces: ${Object.keys(counts).length}`);
console.log(`Snapshot: ${(gz.length / 1024).toFixed(0)} KB gzip · ${(gzBase64.length / 1024).toFixed(0)} KB base64`);
console.log(`Wrote ${path.relative(root, outFile)} and ${path.relative(root, metaFile)}`);
