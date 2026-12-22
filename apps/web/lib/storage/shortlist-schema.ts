/**
 * The shortlist data model and its import file.
 *
 * Design position: one zod schema is both the shape of what is stored and the file a user can
 * export and import, versioned from the first release so a later change is a migration and not a
 * silent misread. Import is all-or-nothing and reports every problem with its path, so a
 * hand-edited file is fixed in one pass instead of one error at a time.
 */
import { POSITION_GROUPS } from '@scoutlens/shared';
import * as z from 'zod/mini';
import './zod-locale';

export const SHORTLIST_VERSION = 2;
/** Oldest file version that is still read; older files are migrated on the way in. */
export const OLDEST_READABLE_VERSION = 1;
export const SHORTLIST_COLUMNS = ['watching', 'analysing', 'recommended', 'rejected'] as const;
export type ShortlistColumn = (typeof SHORTLIST_COLUMNS)[number];

/** Limits keep a pasted file from filling the quota; they are generous for real use. */
export const MAX_ENTRIES = 200;
export const MAX_NOTES_CHARS = 2000;
export const MAX_TAGS = 10;
export const MAX_TAG_CHARS = 30;
const MAX_DISPOSITIONS = 500;
/** A shadow-team slot keeps a ranked list: first choice first. */
export const MAX_PER_SLOT = 3;
export const MAX_RATING = 5;

/** A string of `min` to `max` characters. */
const text = (min: number, max: number) => z.string().check(z.minLength(min), z.maxLength(max));

export const entrySchema = z.object({
  player_id: z.number().check(z.int(), z.positive()),
  comp_season: text(1, 40),
  name: text(1, 120),
  team_name: z.nullable(z.string().check(z.maxLength(120))),
  position_group: z.nullable(z.enum(POSITION_GROUPS)),
  minutes: z.number().check(z.minimum(0)),
  column: z.enum(SHORTLIST_COLUMNS),
  notes: z.string().check(z.maxLength(MAX_NOTES_CHARS)),
  tags: z.array(text(1, MAX_TAG_CHARS)).check(z.maxLength(MAX_TAGS)),
  added_at: text(1, 40),
  /** 1 (weak) to 5 (top target); null while the player is unrated. */
  rating: z.nullable(z.number().check(z.int(), z.minimum(1), z.maximum(MAX_RATING))),
});
export type ShortlistEntry = z.infer<typeof entrySchema>;

export const dispositionSchema = z.object({
  fingerprint: text(1, 200),
  /** The hash of the figures the action was raised on; a changed hash means the evidence moved. */
  evidence_hash: z.string().check(z.maxLength(64)),
  state: z.enum(['done', 'dismissed']),
  at: text(1, 40),
});
export type Disposition = z.infer<typeof dispositionSchema>;

/** The shadow team: a formation id and, per slot id, up to three ranked entry keys. */
export const shadowSchema = z.object({
  formation: text(1, 20),
  slots: z.record(text(1, 20), z.array(text(1, 80)).check(z.maxLength(MAX_PER_SLOT))),
});
export type ShadowTeam = z.infer<typeof shadowSchema>;

export const shortlistSchema = z.object({
  version: z.literal(SHORTLIST_VERSION),
  entries: z.array(entrySchema).check(z.maxLength(MAX_ENTRIES)),
  dispositions: z.array(dispositionSchema).check(z.maxLength(MAX_DISPOSITIONS)),
  shadow: z.nullable(shadowSchema),
});
export type ShortlistData = z.infer<typeof shortlistSchema>;

/** The file written by Export; the extra field is informational and ignored on import. */
export const exportFileSchema = z.extend(shortlistSchema, {
  exported_at: z.optional(z.string()),
});

export const EMPTY_SHORTLIST: ShortlistData = {
  version: SHORTLIST_VERSION,
  entries: [],
  dispositions: [],
  shadow: null,
};

/**
 * Brings a parsed file or stored value up to the current version. Version 1 had no rating and no
 * shadow team, so it gains `rating: null` and no shadow team. Anything else is returned untouched
 * for the schema (or the version check) to judge.
 */
export function migrateShortlist(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || (raw as { version?: unknown }).version !== 1) return raw;
  const v1 = raw as { entries?: unknown };
  const entries = Array.isArray(v1.entries)
    ? v1.entries.map((e: unknown) =>
        e && typeof e === 'object' ? { rating: null, ...(e as object) } : e,
      )
    : v1.entries;
  return { ...raw, version: SHORTLIST_VERSION, entries, shadow: null };
}

export const entryKey = (e: Pick<ShortlistEntry, 'player_id' | 'comp_season'>): string =>
  `${e.player_id}:${e.comp_season}`;

export type ImportResult = { ok: true; data: ShortlistData } | { ok: false; errors: string[] };

const MAX_ERRORS_LISTED = 10;

/** Parses file text. Never throws; every failure becomes a readable line. */
export function parseShortlistImport(text: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['The file is not valid JSON.'] };
  }
  if (raw && typeof raw === 'object' && 'version' in raw) {
    const version = (raw as { version: unknown }).version;
    if (version !== SHORTLIST_VERSION && version !== OLDEST_READABLE_VERSION) {
      return {
        ok: false,
        errors: [
          `Unsupported version ${JSON.stringify(version)}: this app reads versions ${OLDEST_READABLE_VERSION} and ${SHORTLIST_VERSION}.`,
        ],
      };
    }
  }
  const parsed = exportFileSchema.safeParse(migrateShortlist(raw));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'file'}: ${i.message}`);
    const shown = issues.slice(0, MAX_ERRORS_LISTED);
    if (issues.length > shown.length)
      shown.push(`... and ${issues.length - shown.length} more problems.`);
    return { ok: false, errors: shown };
  }
  const data: ShortlistData = {
    version: parsed.data.version,
    entries: parsed.data.entries,
    dispositions: parsed.data.dispositions,
    shadow: parsed.data.shadow,
  };
  const keys = new Set<string>();
  const duplicates = data.entries.filter((e) => {
    const k = entryKey(e);
    const seen = keys.has(k);
    keys.add(k);
    return seen;
  });
  if (duplicates.length > 0) {
    return {
      ok: false,
      errors: duplicates.map(
        (d) => `entries: ${d.name} (${d.comp_season}) appears more than once.`,
      ),
    };
  }
  return { ok: true, data };
}

export function serializeShortlist(data: ShortlistData, now: Date = new Date()): string {
  return JSON.stringify({ ...data, exported_at: now.toISOString() }, null, 2);
}
