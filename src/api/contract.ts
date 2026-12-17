// The songbook API, version 1: what Gigbook (this app) and the Gigspree Worker agree on.
// The prose version, with the reasons, is docs/api-contract.md. The mock server (mock/server.ts)
// implements exactly this, so the app can be built and tested before the Worker has it.
//
// Rows and edits mirror the Telegram page's numbered list (apps/worker/src/core/telegram/pages.ts
// in the assistant repo: ListRowSchema, ListEditSchema, applyListEdit), so a setlist edited here
// and on the page are the same thing. Additions to the row are marked "new".
import { z } from "zod";

export const API_VERSION = "v1";
export const API_PREFIX = "/api/songbook/v1";

const Short = z.string().trim().max(120);
const Https = z
  .string()
  .trim()
  .max(500)
  .regex(/^https:\/\/[^\s]+$/, "Must be an https:// address");
export const RowId = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, "A row's id is letters, digits, - and _");
/** Song ids are made on the device (ULID-like), so a song can be created offline. */
export const SongId = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);
const Link = z.object({ text: z.string().trim().min(1).max(30), url: Https });

// ---------------------------------------------------------------------------------------------
// Setlists: a numbered list block on a gig's Telegram page.
//
// Rows and parts are LOOSE: fields this app doesn't know (added to the page later) are kept as
// they came, because a "set" edit sends the whole row back. A strict or stripping schema here would
// erase them on the page the first time someone edits the row in the app.

/** One step of tonight's arrangement on a row or medley part (the page's own; PR 299 in the assistant repo). */
export const StepSchema = z.looseObject({
  name: z.string().trim().min(1).max(24),
  note: z.string().trim().max(40).optional(),
});
/** Up to 24 steps on a row, and on each medley part. */
export const StepsSchema = z.array(StepSchema).max(24);
export type Step = z.infer<typeof StepSchema>;

export const PartSchema = z.looseObject({
  title: Short.min(1).regex(/^[^\r\n]*$/, "one line"),
  sub: Short.optional(),
  tag: z
    .string()
    .trim()
    .max(12)
    .regex(/^[^|\r\n]*$/, "no bar or new line")
    .optional(),
  note: z.string().trim().max(200).optional(),
  url: Https.optional(),
  links: z.array(Link).max(3).optional(),
  /** new: the band song this medley part is, when known. */
  song_id: SongId.optional(),
  /** Tonight's arrangement for this part; when present it wins over the row's steps and the song's `arrangement`. */
  steps: StepsSchema.optional(),
});
export type Part = z.infer<typeof PartSchema>;

export const DividerRowSchema = z.looseObject({ id: RowId, divider: Short.min(1) });
export const SongRowSchema = z.looseObject({
  id: RowId,
  title: Short.min(1),
  /** Artist or a detail line. */
  sub: Short.optional(),
  /** The key the band plays it in tonight ("G", "F#m"). */
  tag: z.string().trim().max(12).optional(),
  tag_mark: z.string().trim().max(12).optional(),
  people: z
    .array(z.object({ role: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(60) }))
    .max(4)
    .optional(),
  note: z.string().trim().max(200).optional(),
  links: z.array(Link).max(3).optional(),
  /** A medley: the songs run together, in order. */
  parts: z.array(PartSchema).max(12).optional(),
  spare: z.boolean().optional(),
  /** Tonight's arrangement for this row (up to 24 steps). When present it wins over the song's `arrangement`. */
  steps: StepsSchema.optional(),
  /** new: the band song this row is. Rows made on the Telegram page may not have it; the app then matches by title. */
  song_id: SongId.optional(),
});
export const ListRowSchema = z.union([DividerRowSchema, SongRowSchema]);
export type DividerRow = z.infer<typeof DividerRowSchema>;
export type SongRow = z.infer<typeof SongRowSchema>;
export type ListRow = z.infer<typeof ListRowSchema>;
export const isDivider = (r: ListRow): r is DividerRow => typeof (r as { divider?: unknown }).divider === "string";

export const ROWS_MAX = 150;

export const GigSchema = z.object({
  /** The Telegram page's name. */
  page: z.string().min(1).max(80),
  title: z.string().min(1).max(120),
  /** ISO date-time with offset, when the page has one. */
  starts_at: z.string().optional(),
  place: z.string().max(200).optional(),
});
export type Gig = z.infer<typeof GigSchema>;

export const SetlistSchema = z.object({
  /** `<page>:<block id>`; stable for the list's life. */
  id: z.string().min(1).max(130),
  heading: z.string().min(1).max(80),
  gig: GigSchema,
  /** Goes up by one with every change to this list (the page's own change counter for it). */
  rev: z.number().int().nonnegative(),
  rows: z.array(ListRowSchema).max(ROWS_MAX),
  updated_at: z.string(),
  updated_by: z.string().max(60).optional(),
});
export type Setlist = z.infer<typeof SetlistSchema>;

/** One change to a list. Same shapes as the Telegram page's (minus "undo", which is per-person on the page). */
export const ListEditSchema = z.discriminatedUnion("kind", [
  /** Put the row after another (null: first). */
  z.object({ kind: z.literal("move"), id: RowId, after: RowId.nullable() }),
  z.object({ kind: z.literal("set"), row: ListRowSchema }),
  z.object({ kind: z.literal("add"), row: ListRowSchema, after: RowId.nullable() }),
  z.object({ kind: z.literal("remove"), id: RowId }),
]);
export type ListEdit = z.infer<typeof ListEditSchema>;

// ---------------------------------------------------------------------------------------------
// The band song list (new on the Worker: shared by everyone in the group).

export const SongFieldsSchema = z.object({
  title: z.string().trim().min(1).max(120),
  artist: z.string().trim().max(120).optional(),
  /** Written key: "G", "F#m", "Bb". */
  key: z
    .string()
    .trim()
    .regex(/^([A-G][#b]?m?)?$/)
    .optional(),
  tempo_bpm: z.number().int().min(20).max(400).optional(),
  capo: z.number().int().min(0).max(12).optional(),
  /** Seconds. */
  duration_s: z.number().int().min(0).max(3600).optional(),
  notes: z.string().max(2000).optional(),
  /** The band's arrangement: the running order of sections and who does what ("Intro x2 – keys only; V1; Ch; solo: guitar"). */
  arrangement: z.string().max(4000).optional(),
  /** The chord chart, in ChordPro (https://www.chordpro.org). */
  chart: z.string().max(65536).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
});
export type SongFields = z.infer<typeof SongFieldsSchema>;
export const SONG_FIELD_NAMES = Object.keys(SongFieldsSchema.shape) as (keyof SongFields)[];

export const SongSchema = SongFieldsSchema.extend({
  id: SongId,
  /** Goes up by one with every change to the song. */
  version: z.number().int().nonnegative(),
  updated_at: z.string(),
  updated_by: z.string().max(60).optional(),
});
export type Song = z.infer<typeof SongSchema>;
export const SONGS_MAX = 2000;

/** Writes to a song: only the fields sent change. `null` clears an optional field. */
export const SongPatchSchema = z.object({
  fields: z.record(z.string(), z.unknown()),
  /** The song's version the device last saw (absent for a new song). */
  base_version: z.number().int().nonnegative().optional(),
});
export type SongPatch = { fields: Partial<{ [K in keyof SongFields]: SongFields[K] | null }>; base_version?: number };

/** A field that someone else changed after base_version, which this write has now replaced. */
export const OverwriteSchema = z.object({
  field: z.string(),
  previous: z.unknown(),
  by: z.string().optional(),
  at: z.string(),
});
export type Overwrite = z.infer<typeof OverwriteSchema>;

// ---------------------------------------------------------------------------------------------
// Bands, sign-in, changes.

export const BandSchema = z.object({
  /** The Telegram group's id on Gigspree (opaque to the app). */
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(128),
  /** A guest of the group reads only. */
  role: z.enum(["member", "guest"]),
});
export type Band = z.infer<typeof BandSchema>;

export const MemberSchema = z.object({ id: z.string(), name: z.string() });
export type Member = z.infer<typeof MemberSchema>;

export const LinkRequestSchema = z.object({
  code: z.string().min(6).max(64),
  device_name: z.string().trim().min(1).max(60),
});
export const LinkResponseSchema = z.object({
  token: z.string().min(20),
  member: MemberSchema,
  bands: z.array(BandSchema),
});
export type LinkResponse = z.infer<typeof LinkResponseSchema>;

export const MeResponseSchema = z.object({ member: MemberSchema, bands: z.array(BandSchema) });
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const SnapshotSchema = z.object({
  band: BandSchema,
  /** Pass to /changes. Opaque; compare only for equality. */
  cursor: z.string(),
  songs: z.array(SongSchema),
  setlists: z.array(SetlistSchema),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const ChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("song"), song: SongSchema }),
  z.object({ kind: z.literal("song_removed"), id: SongId }),
  /** The whole list as it is now (lists are small; whole is simpler than row diffs). */
  z.object({ kind: z.literal("setlist"), setlist: SetlistSchema }),
  z.object({ kind: z.literal("setlist_removed"), id: z.string() }),
  /** The member's role changed (made a guest, or no longer one). */
  z.object({ kind: z.literal("band"), band: BandSchema }),
]);
export type Change = z.infer<typeof ChangeSchema>;

export const ChangesResponseSchema = z.object({
  cursor: z.string(),
  changes: z.array(ChangeSchema),
  /** More changes wait: call again with the new cursor. */
  more: z.boolean(),
});
export type ChangesResponse = z.infer<typeof ChangesResponseSchema>;

export const SetlistEditRequestSchema = z.object({
  edits: z.array(ListEditSchema).min(1).max(50),
  /** The list's rev the device last saw. Informational: edits name rows by id and always apply to the list as it is. */
  base_rev: z.number().int().nonnegative(),
});
export const SetlistEditResponseSchema = z.object({
  setlist: SetlistSchema,
  /** Per edit: false when it changed nothing (row gone, already there, list full). */
  applied: z.array(z.boolean()),
});
export type SetlistEditResponse = z.infer<typeof SetlistEditResponseSchema>;

export const SongWriteResponseSchema = z.object({
  song: SongSchema,
  overwrote: z.array(OverwriteSchema),
});
export type SongWriteResponse = z.infer<typeof SongWriteResponseSchema>;

export const ErrorCodes = [
  "unauthorized", // 401: no token, bad token, revoked token
  "not_found", // 404: also for a band the member is not in
  "read_only", // 403: a guest writing
  "validation_failed", // 400
  "cursor_expired", // 410: fetch the snapshot again
  "code_invalid", // 400: link code wrong, used or expired
  "limit_reached", // 400: 2000 songs, 150 rows
  "id_taken", // 409: a song id that was used and removed
  "idempotency_mismatch", // 422: same Idempotency-Key, different body
  "rate_limited", // 429
] as const;
export type ErrorCode = (typeof ErrorCodes)[number];
export const ErrorSchema = z.object({ error: z.enum(ErrorCodes), message: z.string() });

/** The routes, for the record (method, path under API_PREFIX). */
export const ROUTES = {
  link: ["POST", "/link"],
  me: ["GET", "/me"],
  revoke: ["DELETE", "/token"],
  snapshot: ["GET", "/bands/:band/snapshot"],
  changes: ["GET", "/bands/:band/changes?since=:cursor"],
  editSetlist: ["POST", "/bands/:band/setlists/:setlist/edits"],
  putSong: ["PUT", "/bands/:band/songs/:song"],
  removeSong: ["DELETE", "/bands/:band/songs/:song"],
} as const;
