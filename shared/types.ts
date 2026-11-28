export type SourceId =
  | 'ynet'
  | 'walla'
  | 'x'
  | 'facebook'
  | 'linkedin'
  | 'sports_tech';

export type SocialSourceId = 'x' | 'facebook' | 'linkedin';

export type TopicId =
  | 'beitar-jerusalem'
  | 'real-madrid'
  | 'israeli-politics'
  | 'soccer'
  | 'technology'
  | 'science'
  | 'health'
  | 'general';

export type LanguageCode = 'he' | 'en';

export type SummarizerMode = 'ollama' | 'extractive';

export interface FeedItem {
  id: string;
  source: SourceId;
  sourceLabel: string;
  externalUrl: string;
  title: string;
  author: string;
  summary: string;
  rawSnippet: string;
  language: LanguageCode;
  topics: TopicId[];
  score: number;
  publishedAt: string;
  fetchedAt: string;
  isSample: boolean;
  isBookmarked: boolean;
  isRead: boolean;
  batchId: string;
}

export interface BriefingSection {
  id: string;
  title: string;
  bullets: Array<{
    text: string;
    language: LanguageCode;
    postId: string;
    source: SourceId;
    externalUrl: string;
  }>;
}

export interface BriefingDigest {
  batchId: string;
  generatedAt: string;
  nextRefreshAt: string;
  summarizerMode: SummarizerMode;
  postCount: number;
  sections: BriefingSection[];
  sourceCounts: Record<SourceId, number>;
  ingestedCounts: Record<SocialSourceId, number>;
}

export interface SourceQuotaMap {
  ynet: number;
  walla: number;
  x: number;
  facebook: number;
  linkedin: number;
  sports_tech: number;
}

export interface CustomBridgeUrls {
  x: string[];
  facebook: string[];
  linkedin: string[];
  extraRss: string[];
}

export interface AppSettings {
  quotas: SourceQuotaMap;
  bridges: CustomBridgeUrls;
  ollamaBaseUrl: string;
  ollamaModel: string;
  theme: 'light' | 'dark';
  autoBrowserSync: boolean;
}

export interface IngestItemInput {
  externalUrl: string;
  title?: string;
  author?: string;
  content: string;
  publishedAt?: string;
}

export interface IngestPayload {
  items: IngestItemInput[];
  triggerRefresh?: boolean;
}

export interface AuthStatus {
  passcodeRequired: boolean;
  authenticated: boolean;
}

export const SOURCE_META: Record<
  SourceId,
  { label: string; shortLabel: string; isSocial: boolean }
> = {
  ynet: { label: 'Ynet', shortLabel: 'Ynet', isSocial: false },
  walla: { label: 'Walla', shortLabel: 'Walla', isSocial: false },
  x: { label: 'X (Twitter)', shortLabel: 'X', isSocial: true },
  facebook: { label: 'Facebook', shortLabel: 'Facebook', isSocial: true },
  linkedin: { label: 'LinkedIn', shortLabel: 'LinkedIn', isSocial: true },
  sports_tech: { label: 'Sports & Tech', shortLabel: 'Sports & Tech', isSocial: false },
};

export const TOPIC_META: Record<TopicId, { label: string; priority: number }> = {
  'beitar-jerusalem': { label: 'Beitar Jerusalem', priority: 30 },
  'real-madrid': { label: 'Real Madrid', priority: 30 },
  'israeli-politics': { label: 'Israeli Politics', priority: 24 },
  soccer: { label: 'Soccer', priority: 18 },
  technology: { label: 'Technology', priority: 18 },
  science: { label: 'Science', priority: 16 },
  health: { label: 'Health', priority: 16 },
  general: { label: 'General', priority: 0 },
};

export const DEFAULT_SETTINGS: AppSettings = {
  quotas: {
    ynet: 12,
    walla: 12,
    x: 12,
    facebook: 8,
    linkedin: 8,
    sports_tech: 8,
  },
  bridges: {
    x: [],
    facebook: [],
    linkedin: [],
    extraRss: [],
  },
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  theme: 'light',
  autoBrowserSync: false,
};
