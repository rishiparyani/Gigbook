// Two-way sync for one band (docs/api-contract.md, "Reading" and "Writing").
//
// The device keeps the server's state as last seen (`songs`, `setlists`) and an outbox of writes
// not yet accepted. What the screens show is the server's state with the outbox laid over it
// (`viewOf`), so a change shows at once, offline or not, and lands as the same change on the server.
//
// `sync` sends the outbox in order, then pulls what others changed. It reads and writes the band's
// data only through `io`, one small step at a time, so edits made while a sync runs are never lost.
import type { Api } from "../api/client";
import { ApiError, isTransient } from "../api/client";
import type { Band, Change, ListEdit, Overwrite, Setlist, Song, SongFields, SongPatch } from "../api/contract";
import { newId } from "../util/ids";
import { applyListEdits } from "./listEdits";

export type OutboxEntry = {
  /** Also the Idempotency-Key: a retry of the same entry is the same request. */
  key: string;
  createdAt: string;
  tries: number;
  lastError?: string;
} & (
  | { type: "setlist"; setlistId: string; edits: ListEdit[]; baseRev: number }
  | { type: "song"; songId: string; patch: SongPatch }
  | { type: "song_remove"; songId: string }
);

export interface BandData {
  band: Band;
  /** The demo band: lives only on this device, no server. */
  local: boolean;
  cursor: string | null;
  songs: Record<string, Song>;
  setlists: Record<string, Setlist>;
  outbox: OutboxEntry[];
  lastSyncedAt: string | null;
}

export type Notice =
  | { kind: "overwrote"; songId: string; title: string; overwrote: Overwrite[] }
  | { kind: "dropped"; what: string; message: string }
  | { kind: "role"; band: Band };

export function emptyBand(band: Band, local = false): BandData {
  return { band, local, cursor: null, songs: {}, setlists: {}, outbox: [], lastSyncedAt: null };
}

// --- The view: server state + outbox --------------------------------------------------------

export function applySongPatch(song: Song | undefined, id: string, patch: SongPatch, meta?: { at: string; by?: string }): Song {
  const next: Record<string, unknown> = song ? { ...song } : { id, version: 0, updated_at: meta?.at ?? new Date(0).toISOString() };
  for (const [k, v] of Object.entries(patch.fields)) {
    if (v === null || v === undefined) delete next[k];
    else next[k] = v;
  }
  if (meta) {
    next.updated_at = meta.at;
    if (meta.by) next.updated_by = meta.by;
  }
  return next as Song;
}

export interface BandView {
  songs: Record<string, Song>;
  setlists: Record<string, Setlist>;
  /** Songs and setlists with writes not yet accepted by the server. */
  pendingSongs: Set<string>;
  pendingSetlists: Set<string>;
}

export function viewOf(d: BandData): BandView {
  if (!d.outbox.length) return { songs: d.songs, setlists: d.setlists, pendingSongs: new Set(), pendingSetlists: new Set() };
  const songs = { ...d.songs };
  const setlists = { ...d.setlists };
  const pendingSongs = new Set<string>();
  const pendingSetlists = new Set<string>();
  for (const e of d.outbox) {
    if (e.type === "song") {
      songs[e.songId] = applySongPatch(songs[e.songId], e.songId, e.patch);
      pendingSongs.add(e.songId);
    } else if (e.type === "song_remove") {
      delete songs[e.songId];
      pendingSongs.add(e.songId);
    } else {
      const s = setlists[e.setlistId];
      if (!s) continue;
      setlists[e.setlistId] = { ...s, rows: applyListEdits(s.rows, e.edits).rows };
      pendingSetlists.add(e.setlistId);
    }
  }
  return { songs, setlists, pendingSongs, pendingSetlists };
}

// --- Making changes -------------------------------------------------------------------------

const nowIso = () => new Date().toISOString();

export function queueSetlistEdits(d: BandData, setlistId: string, edits: ListEdit[]): BandData {
  const base = d.setlists[setlistId];
  if (!base || !edits.length) return d;
  if (d.local) {
    const { rows, applied } = applyListEdits(base.rows, edits);
    if (!applied.some(Boolean)) return d;
    return { ...d, setlists: { ...d.setlists, [setlistId]: { ...base, rows, rev: base.rev + 1, updated_at: nowIso() } } };
  }
  const entry: OutboxEntry = { type: "setlist", key: newId(), createdAt: nowIso(), tries: 0, setlistId, edits, baseRev: base.rev };
  return { ...d, outbox: [...d.outbox, entry] };
}

/** Changes song fields (creates the song when `songId` is new). `undefined`/`null` clears a field. */
export function queueSongPatch(d: BandData, songId: string, fields: SongPatch["fields"]): BandData {
  const base = d.songs[songId];
  const patch: SongPatch = { fields, base_version: base?.version };
  if (d.local) {
    const song = applySongPatch(base, songId, patch, { at: nowIso() });
    song.version = (base?.version ?? 0) + 1;
    return { ...d, songs: { ...d.songs, [songId]: song } };
  }
  const entry: OutboxEntry = { type: "song", key: newId(), createdAt: nowIso(), tries: 0, songId, patch };
  return { ...d, outbox: [...d.outbox, entry] };
}

export function queueSongRemove(d: BandData, songId: string): BandData {
  if (d.local) {
    const { [songId]: _gone, ...songs } = d.songs;
    return { ...d, songs };
  }
  // A song made on this device and never sent: just forget it.
  if (!d.songs[songId]) {
    const outbox = d.outbox.filter((e) => !(e.type === "song" && e.songId === songId));
    return { ...d, outbox };
  }
  const entry: OutboxEntry = { type: "song_remove", key: newId(), createdAt: nowIso(), tries: 0, songId };
  return { ...d, outbox: [...d.outbox, entry] };
}

/** The fields that differ between a song and an edited copy, as a patch (`null` clears). */
export function diffSong(before: Partial<SongFields>, after: Partial<SongFields>): SongPatch["fields"] {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    if (["id", "version", "updated_at", "updated_by"].includes(k)) continue;
    const a = (before as Record<string, unknown>)[k];
    const b = (after as Record<string, unknown>)[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    out[k] = b === undefined || b === "" ? null : b;
  }
  return out as SongPatch["fields"];
}

// --- Applying what the server says ----------------------------------------------------------

export function applyChanges(d: BandData, changes: Change[]): { data: BandData; notices: Notice[] } {
  const songs = { ...d.songs };
  const setlists = { ...d.setlists };
  let band = d.band;
  const notices: Notice[] = [];
  for (const c of changes) {
    if (c.kind === "song") {
      const prev = songs[c.song.id];
      if (!prev || prev.version <= c.song.version) songs[c.song.id] = c.song;
    } else if (c.kind === "song_removed") delete songs[c.id];
    else if (c.kind === "setlist") {
      const prev = setlists[c.setlist.id];
      if (!prev || prev.rev <= c.setlist.rev) setlists[c.setlist.id] = c.setlist;
    } else if (c.kind === "setlist_removed") delete setlists[c.id];
    else {
      if (c.band.role !== band.role) notices.push({ kind: "role", band: c.band });
      band = c.band;
    }
  }
  return { data: { ...d, band, songs, setlists }, notices };
}

// --- Sync -----------------------------------------------------------------------------------

export interface SyncIO {
  get(): BandData;
  update(fn: (d: BandData) => BandData): void;
}

export class AuthLostError extends Error {
  constructor() {
    super("This device is no longer linked. Ask the bot for a new link with /songbook.");
    this.name = "AuthLostError";
  }
}

export interface SyncResult {
  notices: Notice[];
  /** Everything was sent and pulled. False when offline or the server is struggling. */
  complete: boolean;
  error?: string;
}

const describe = (e: OutboxEntry, d: BandData) =>
  e.type === "setlist"
    ? `a change to “${d.setlists[e.setlistId]?.heading ?? "a setlist"}”`
    : e.type === "song"
      ? `a change to “${d.songs[e.songId]?.title ?? e.patch.fields.title ?? "a song"}”`
      : `removing “${d.songs[e.songId]?.title ?? "a song"}”`;

export async function sync(api: Api, io: SyncIO): Promise<SyncResult> {
  const notices: Notice[] = [];
  const start = io.get();
  if (start.local) return { notices, complete: true };
  const bandId = start.band.id;

  // 1. Send the outbox, oldest first. Stop at the first that can't go now (keeps the order).
  for (;;) {
    const d = io.get();
    const e = d.outbox[0];
    if (!e) break;
    try {
      if (e.type === "setlist") {
        const r = await api.editSetlist(bandId, e.setlistId, e.edits, e.baseRev, e.key);
        io.update((x) => ({
          ...x,
          setlists: newer(x.setlists[r.setlist.id], r.setlist) ? { ...x.setlists, [r.setlist.id]: r.setlist } : x.setlists,
          outbox: x.outbox.filter((o) => o.key !== e.key),
        }));
      } else if (e.type === "song") {
        const r = await api.putSong(bandId, e.songId, e.patch, e.key);
        io.update((x) => ({
          ...x,
          songs: !x.songs[r.song.id] || x.songs[r.song.id]!.version <= r.song.version ? { ...x.songs, [r.song.id]: r.song } : x.songs,
          outbox: x.outbox.filter((o) => o.key !== e.key),
        }));
        if (r.overwrote.length) notices.push({ kind: "overwrote", songId: r.song.id, title: r.song.title, overwrote: r.overwrote });
      } else {
        await api.removeSong(bandId, e.songId, e.key).catch((err) => {
          if (err instanceof ApiError && err.code === "not_found") return; // already gone: same result
          throw err;
        });
        io.update((x) => {
          const { [e.songId]: _gone, ...songs } = x.songs;
          return { ...x, songs, outbox: x.outbox.filter((o) => o.key !== e.key) };
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) throw new AuthLostError();
      const message = err instanceof Error ? err.message : String(err);
      if (isTransient(err)) {
        io.update((x) => ({ ...x, outbox: x.outbox.map((o) => (o.key === e.key ? { ...o, tries: o.tries + 1, lastError: message } : o)) }));
        return { notices, complete: false, error: message };
      }
      // The server refused it for good (a guest, a removed setlist, a bad value): drop it, say so.
      notices.push({ kind: "dropped", what: describe(e, d), message });
      io.update((x) => ({ ...x, outbox: x.outbox.filter((o) => o.key !== e.key) }));
    }
  }

  // 2. Pull what others changed.
  try {
    let cursor = io.get().cursor;
    if (cursor === null) {
      await pullSnapshot(api, io);
    } else {
      for (;;) {
        let r;
        try {
          r = await api.changes(bandId, cursor);
        } catch (err) {
          if (err instanceof ApiError && err.code === "cursor_expired") {
            await pullSnapshot(api, io);
            break;
          }
          throw err;
        }
        let got: Notice[] = [];
        io.update((x) => {
          const a = applyChanges(x, r.changes);
          got = a.notices;
          return { ...a.data, cursor: r.cursor };
        });
        notices.push(...got);
        cursor = r.cursor;
        if (!r.more) break;
      }
    }
    io.update((x) => ({ ...x, lastSyncedAt: nowIso() }));
    return { notices, complete: true };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) throw new AuthLostError();
    if (err instanceof ApiError && err.code === "not_found") {
      notices.push({ kind: "dropped", what: "this band", message: "You're no longer in this band's group." });
    }
    return { notices, complete: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function pullSnapshot(api: Api, io: SyncIO) {
  const s = await api.snapshot(io.get().band.id);
  io.update((x) => ({
    ...x,
    band: s.band,
    cursor: s.cursor,
    songs: Object.fromEntries(s.songs.map((song) => [song.id, song])),
    setlists: Object.fromEntries(s.setlists.map((l) => [l.id, l])),
  }));
}

const newer = (prev: Setlist | undefined, next: Setlist) => !prev || prev.rev <= next.rev;
