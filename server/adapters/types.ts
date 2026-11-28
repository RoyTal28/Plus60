import type { AppSettings, SourceId } from '../../shared/types.js';
import type { FeedRepository } from '../db.js';

export interface RawPost {
  source: SourceId;
  externalUrl: string;
  title: string;
  author: string;
  content: string;
  publishedAt: string;
  isSample?: boolean;
  sourceRank?: number;
}

export interface AdapterContext {
  settings: AppSettings;
  repo: FeedRepository;
}

export interface SourceAdapter {
  id: SourceId;
  label: string;
  fetch(limit: number, ctx: AdapterContext): Promise<RawPost[]>;
}
