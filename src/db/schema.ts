import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const qoeMetrics = pgTable('qoe_metrics', {
  id: serial('id').primaryKey(),
  sampleId: text('sample_id').notNull(),
  platform: text('platform').notNull(), // web | pwa | android-mobile | android-tv | smart-tv | music-app
  vertical: text('vertical').notNull().default('tv'), // cine | futbol | tv | music | kids | juegos | iptv
  startupMs: integer('startup_ms').notNull(),
  rebufferCount: integer('rebuffer_count').notNull().default(0),
  rebufferMs: integer('rebuffer_ms').notNull().default(0),
  resolution: text('resolution'),
  stallFailoverUsed: boolean('stall_failover_used').notNull().default(false),
  failed: boolean('failed').notNull().default(false),
  sourceUrl: text('source_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const channelHealthSnapshots = pgTable('channel_health_snapshots', {
  trackKey: text('track_key').primaryKey(),
  status: text('status').notNull(), // up | degraded | down | unknown
  latencyMs: integer('latency_ms'),
  failCount: integer('fail_count').notNull().default(0),
  hasVideo: boolean('has_video').notNull().default(true),
  audioOnly: boolean('audio_only').notNull().default(false),
  videoCodec: text('video_codec'),
  audioCodec: text('audio_codec'),
  checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
});

export const catalogIndexEntries = pgTable('catalog_index_entries', {
  entryKey: text('entry_key').primaryKey(),
  mediaType: text('media_type').notNull(),
  title: text('title').notNull(),
  tmdbId: integer('tmdb_id'),
  year: text('year'),
  sources: jsonb('sources').$type<string[]>().notNull().default([]),
  indexedAt: timestamp('indexed_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminAuditEvents = pgTable('admin_audit_events', {
  id: serial('id').primaryKey(),
  eventId: text('event_id').notNull(),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  severity: text('severity').notNull().default('info'), // info | warn | error
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export interface StoredXtreamAccountRecord {
  username: string;
  password: string;
  active: boolean;
}

export const xtreamProviders = pgTable('xtream_providers', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull().default('xtream'),
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull(),
  accentColor: text('accent_color').notNull().default('#8B5CF6'),
  enabled: boolean('enabled').notNull().default(true),
  accounts: jsonb('accounts').$type<StoredXtreamAccountRecord[]>().notNull().default([]),
  seedVersion: integer('seed_version').notNull().default(1),
  manualOverride: boolean('manual_override').notNull().default(false),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const xtreamCatalogCache = pgTable('xtream_catalog_cache', {
  providerId: text('provider_id').primaryKey(),
  syncedAt: bigint('synced_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  counts: jsonb('counts').$type<Record<string, number>>().notNull().default({}),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
});

export interface StoredLiveChannelTrackRecord {
  id: string;
  label: string;
  lang: string;
  quality: string;
  sourceUrl: string;
  resolverType: string;
  referer?: string;
}

export const liveChannelsRegistry = pgTable('live_channels_registry', {
  id: text('id').primaryKey(),
  dial: integer('dial').notNull().default(999),
  name: text('name').notNull(),
  shortMark: text('short_mark').notNull().default('TV'),
  brandTone: text('brand_tone').notNull().default('#8B5CF6'),
  network: text('network').notNull().default('RiffanTV'),
  category: text('category').notNull().default('generalistas'),
  quality: text('quality').notNull().default('1080p HD'),
  description: text('description').notNull().default(''),
  logoUrl: text('logo_url'),
  countryCode: text('country_code'),
  sourceHub: text('source_hub'),
  tracks: jsonb('tracks').$type<StoredLiveChannelTrackRecord[]>().notNull().default([]),
  enabled: boolean('enabled').notNull().default(true),
  manualOverride: boolean('manual_override').notNull().default(false),
  seedVersion: integer('seed_version').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});
