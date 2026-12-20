import { gunzipSync, strFromU8 } from 'fflate';
import type {
  LoadedSnapshot,
  NamespaceDef,
  SnapshotEnvelope,
  SnapshotPayload,
  Tag,
  TagDatabase,
} from './types';

export function normalizeText(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function splitZhAliases(zh: string): { primary: string; aliases: string[] } {
  const parts = zh
    .split(/[;；]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return { primary: zh.trim(), aliases: [] };
  return { primary: parts[0], aliases: parts };
}

export function buildDatabase(payload: SnapshotPayload): TagDatabase {
  if (!payload || !Array.isArray(payload.namespaces) || !Array.isArray(payload.tags)) {
    throw new Error('Invalid snapshot payload');
  }
  const namespaces: NamespaceDef[] = payload.namespaces.map((ns) => ({
    id: String(ns.id),
    abbr: String(ns.abbr),
    zh: String(ns.zh),
    weight: Number(ns.weight) || 0,
  }));
  const tags: Tag[] = [];
  for (const row of payload.tags) {
    if (!Array.isArray(row) || row.length < 3) continue;
    const nsIndex = Number(row[0]);
    const ns = namespaces[nsIndex];
    const en = String(row[1] ?? '').trim();
    const zh = String(row[2] ?? '').replace(/\s+/g, ' ').trim();
    if (!ns || !en || !zh) continue;
    const { primary, aliases } = splitZhAliases(zh);
    tags.push({
      ns: ns.id,
      nsAbbr: ns.abbr,
      nsZh: ns.zh,
      nsIndex,
      weight: ns.weight,
      en,
      enLower: normalizeText(en),
      zh,
      zhLower: normalizeText(zh),
      zhPrimary: primary,
      aliases,
      aliasLower: aliases.map(normalizeText),
      pairedGender: false,
    });
  }
  if (!tags.length) throw new Error('Snapshot contains no usable tags');

  // A "paired" tag is one whose English key exists in both male: and female:.
  // Only these need a gender prefix in the generic English insertion mode.
  const maleKeys = new Set<string>();
  const femaleKeys = new Set<string>();
  for (const tag of tags) {
    if (tag.ns === 'male') maleKeys.add(tag.enLower);
    else if (tag.ns === 'female') femaleKeys.add(tag.enLower);
  }
  for (const tag of tags) {
    if (tag.ns === 'male') tag.pairedGender = femaleKeys.has(tag.enLower);
    else if (tag.ns === 'female') tag.pairedGender = maleKeys.has(tag.enLower);
  }

  return { namespaces, tags };
}

export function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export type GzipDecoder = (base64: string) => Promise<string>;

export async function gunzipBase64(base64: string): Promise<string> {
  // fflate is a small pure-JS inflater, so this also works in browsers/sandboxes
  // without DecompressionStream or Web Streams.
  const bytes = gunzipSync(decodeBase64(base64));
  return strFromU8(bytes);
}

export async function loadSnapshot(
  envelope: SnapshotEnvelope,
  decode: GzipDecoder = gunzipBase64,
): Promise<LoadedSnapshot> {
  if (!envelope || envelope.format !== 1 || typeof envelope.payloadGzBase64 !== 'string') {
    throw new Error('Unsupported snapshot format');
  }
  const json = await decode(envelope.payloadGzBase64);
  const payload = JSON.parse(json) as SnapshotPayload;
  const db = buildDatabase(payload);
  return {
    db,
    source: envelope.source,
    tagCount: db.tags.length,
    namespaceCounts: envelope.namespaceCounts,
  };
}

export function getNamespaceLabel(db: TagDatabase, nsId: string): string {
  return db.namespaces.find((ns) => ns.id === nsId)?.zh ?? nsId;
}
