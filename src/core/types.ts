export interface NamespaceDef {
  id: string;
  abbr: string;
  zh: string;
  weight: number;
}

export interface SourceMeta {
  repo: string;
  branch: string;
  sha: string;
  license: string;
  upstreamVersion: number;
  fetchedAt: string;
  fetchedFrom?: string;
}

export interface SnapshotEnvelope {
  format: 1;
  source: SourceMeta;
  tagCount: number;
  namespaceCounts?: Record<string, number>;
  payloadGzBase64: string;
}

export interface SnapshotPayload {
  namespaces: NamespaceDef[];
  tags: Array<[number, string, string]>;
}

export interface Tag {
  ns: string;
  nsAbbr: string;
  nsZh: string;
  nsIndex: number;
  weight: number;
  en: string;
  enLower: string;
  zh: string;
  zhLower: string;
  zhPrimary: string;
  aliases: string[];
  aliasLower: string[];
  /** True when the same English tag exists in both the male and female namespaces. */
  pairedGender: boolean;
}

export interface TagDatabase {
  namespaces: NamespaceDef[];
  tags: Tag[];
}

export interface LoadedSnapshot {
  db: TagDatabase;
  source: SourceMeta;
  tagCount: number;
  namespaceCounts?: Record<string, number>;
}

export type FormatMode = 'eh' | 'en' | 'zh';
export type SiteMode = 'auto' | 'eh' | 'en' | 'zh' | 'off';
export type CandidateVariant = 'neutral' | 'female' | 'male';
