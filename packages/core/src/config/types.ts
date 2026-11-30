import type { z } from 'zod';
import type {
  aiSchema,
  appSchema,
  notificationSchema,
  platformsSchema,
  pluginsSchema,
  reportSchema,
  storageSchema,
  timelineSchema,
} from './schemas.js';

/**
 * Config types are derived from the Zod schemas (single source of truth) — there
 * are no longer hand-written twins to drift. The YAML/schema are snake_case; the
 * runtime is camelCase (the loader's camelizeKeys), so we apply a type-level
 * snake→camel transform to the inferred shapes.
 */

type SnakeToCamel<S extends string> = S extends `${infer H}_${infer T}`
  ? `${H}${Capitalize<SnakeToCamel<T>>}`
  : S;

type Camelize<T> = T extends Array<infer U>
  ? Array<Camelize<U>>
  : T extends object
    ? { [K in keyof T as SnakeToCamel<K & string>]: Camelize<T[K]> }
    : T;

export type AppSettings = Camelize<z.infer<typeof appSchema>>;
export type PlatformsConfig = Camelize<z.infer<typeof platformsSchema>>;
export type StorageConfig = Camelize<z.infer<typeof storageSchema>>;
export type AIConfig = Camelize<z.infer<typeof aiSchema>>;
export type NotificationConfig = Camelize<z.infer<typeof notificationSchema>>;
export type TimelineConfig = Camelize<z.infer<typeof timelineSchema>>;
export type PluginsConfig = Camelize<z.infer<typeof pluginsSchema>>;

// report.regions is a Record keyed by Region IDs (new_items, …) — NOT config
// fields — so its keys stay snake_case (see loader.ts). Everything else camelizes.
type RawReport = z.infer<typeof reportSchema>;
export type ReportConfig = Omit<Camelize<RawReport>, 'regions'> & {
  regions: RawReport['regions'];
};

// Keywords come from parseKeywords (a DSL), not a Zod schema.
export type KeywordPattern = string | { pattern: string };
export interface KeywordsConfig {
  globalFilters: KeywordPattern[];
  wordGroups: Array<{
    name: string;
    alias?: string;
    displayName?: string;
    keywords: string[];
    required: KeywordPattern[];
    filters: KeywordPattern[];
    regexPatterns: string[];
    maxCount?: number;
  }>;
}

export interface AppConfig {
  app: AppSettings;
  platforms: PlatformsConfig;
  report: ReportConfig;
  storage: StorageConfig;
  ai: AIConfig;
  notification: NotificationConfig;
  timeline: TimelineConfig;
  plugins: PluginsConfig;
  keywords: KeywordsConfig;
}
