// The songbook API (docs/api-contract.md) held in memory: the reference the Worker can be checked
// against, the backend of `npm run mock`, and what the sync tests run against.
import {
  ListEditSchema,
  SONGS_MAX,
  SongFieldsSchema,
  SONG_FIELD_NAMES,
  type Band,
  type Change,
  type ChangesResponse,
  type ErrorCode,
  type ListEdit,
  type ListRow,
  type LinkResponse,
  type MeResponse,
  type Overwrite,
  type Setlist,
  type SetlistEditResponse,
  type Snapshot,
  type Song,
  type SongPatch,
  type SongWriteResponse,
} from "../src/api/contract";
import { applyListEdits } from "../src/sync/listEdits";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

interface Group {
  id: string;
  title: string;
  members: Set<string>;
  guests: Set<string>;
  songs: Map<string, Song>;
  /** Per song, per field: when it last changed and by whom. */
  fieldChanges: Map<string, Record<string, { version: number; by?: string; at: string }>>;
  removedSongs: Set<string>;
  setlists: Map<string, Setlist>;
  /** The change counter: entry n names what changed at n. */
  log: { n: number; kind: Change["kind"]; id: string; member?: string }[];
  /** Changes at or below this were forgotten. */
  floor: number;
}

const CHANGES_PAGE = 200;

export class MemoryServer {
  private members = new Map<string, { id: string; name: string }>();
  private groups = new Map<string, Group>();
  private tokens = new Map<string, string>();
  private codes = new Map<string, { member: string; expires: number; used: boolean }>();
  private idem = new Map<string, { body: string; result: unknown }>();
  private n = 0;
  now: () => Date = () => new Date();

  // --- Setting up (what the bot and the Telegram page do) --------------------------------------

  addMember(id: string, name: string) {
    this.members.set(id, { id, name });
  }
  addGroup(id: string, title: string, members: string[], guests: string[] = []) {
    this.groups.set(id, {
      id,
      title,
      members: new Set(members),
      guests: new Set(guests),
      songs: new Map(),
      fieldChanges: new Map(),
      removedSongs: new Set(),
      setlists: new Map(),
      log: [],
      floor: 0,
    });
  }
  setGuest(group: string, member: string, guest: boolean) {
    const g = this.group(group);
    if (guest) g.guests.add(member);
    else g.guests.delete(member);
    this.logChange(g, "band", member);
  }
  removeFromGroup(group: string, member: string) {
    this.group(group).members.delete(member);
  }
  /** The bot's `/songbook`: a one-time code for this member. */
  issueCode(member: string, code: string, ttlMs = 10 * 60_000) {
    this.codes.set(code, { member, expires: this.now().getTime() + ttlMs, used: false });
  }
  /** A setlist made or changed on the Telegram page. */
  putSetlistFromPage(group: string, setlist: Omit<Setlist, "rev" | "updated_at"> & { rev?: number }, by?: string) {
    const g = this.group(group);
    const prev = g.setlists.get(setlist.id);
    const next: Setlist = { ...setlist, rev: (prev?.rev ?? 0) + 1, updated_at: this.now().toISOString(), updated_by: by };
    g.setlists.set(setlist.id, next);
    this.logChange(g, "setlist", setlist.id);
    return next;
  }
  /** An edit made on the Telegram page (same rules as the app's). */
  editFromPage(group: string, setlist: string, edits: ListEdit[], by = "Telegram") {
    const g = this.group(group);
    const s = g.setlists.get(setlist);
    if (!s) throw new Error("no such setlist");
    return this.applyEdits(g, s, edits, by);
  }
  /** Forget change history up to now (as a server with a bounded log would). */
  forgetHistory(group: string) {
    const g = this.group(group);
    g.floor = this.n;
    g.log = [];
  }

  // --- The API ----------------------------------------------------------------------------------

  link(code: string, deviceName: string): LinkResponse {
    if (!deviceName.trim()) throw new HttpError(400, "validation_failed", "device_name is required");
    const c = this.codes.get(code);
    if (!c || c.used || c.expires < this.now().getTime())
      throw new HttpError(400, "code_invalid", "That link has expired or was used. Ask the bot for a new one with /songbook.");
    c.used = true;
    const token = `tok_${c.member}_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    this.tokens.set(token, c.member);
    return { token, ...this.me(token) };
  }

  me(token: string | null): MeResponse {
    const member = this.memberOf(token);
    const bands: Band[] = [];
    for (const g of this.groups.values()) if (g.members.has(member.id)) bands.push(this.bandFor(g, member.id));
    return { member, bands };
  }

  revoke(token: string | null) {
    this.memberOf(token);
    this.tokens.delete(token!);
  }

  snapshot(token: string | null, band: string): Snapshot {
    const { g, member } = this.access(token, band);
    const setlists = [...g.setlists.values()].sort((a, b) => (b.gig.starts_at ?? "").localeCompare(a.gig.starts_at ?? ""));
    return {
      band: this.bandFor(g, member),
      cursor: String(this.n),
      songs: [...g.songs.values()],
      setlists,
    };
  }

  changes(token: string | null, band: string, since: string): ChangesResponse {
    const { g, member } = this.access(token, band);
    const from = Number(since);
    if (!Number.isInteger(from) || from < g.floor || from > this.n)
      throw new HttpError(410, "cursor_expired", "Fetch the snapshot again");
    const entries = g.log.filter((e) => e.n > from && (e.kind !== "band" || e.id === member));
    const page = entries.slice(0, CHANGES_PAGE);
    const more = entries.length > page.length;
    // Only the latest state of each thing matters; keep each thing once, at its last place.
    const lastAt = new Map<string, number>();
    page.forEach((e, i) => lastAt.set(`${e.kind.replace("_removed", "")}:${e.id}`, i));
    const changes: Change[] = [];
    page.forEach((e, i) => {
      if (lastAt.get(`${e.kind.replace("_removed", "")}:${e.id}`) !== i) return;
      if (e.kind === "song" || e.kind === "song_removed") {
        const s = g.songs.get(e.id);
        changes.push(s ? { kind: "song", song: s } : { kind: "song_removed", id: e.id });
      } else if (e.kind === "setlist" || e.kind === "setlist_removed") {
        const s = g.setlists.get(e.id);
        changes.push(s ? { kind: "setlist", setlist: s } : { kind: "setlist_removed", id: e.id });
      } else changes.push({ kind: "band", band: this.bandFor(g, member) });
    });
    const cursor = more ? String(page.at(-1)!.n) : String(this.n);
    return { cursor, changes, more };
  }

  editSetlist(
    token: string | null,
    band: string,
    setlist: string,
    body: { edits: unknown; base_rev: unknown },
    key: string | null,
  ): SetlistEditResponse {
    const { g, member } = this.access(token, band, true);
    return this.idempotent(key, member, { band, setlist, body }, () => {
      const s = g.setlists.get(setlist);
      if (!s) throw new HttpError(404, "not_found", "No such setlist");
      if (!Array.isArray(body.edits) || body.edits.length < 1 || body.edits.length > 50)
        throw new HttpError(400, "validation_failed", "edits: 1 to 50");
      const edits = body.edits.map((e) => {
        const p = ListEditSchema.safeParse(e);
        if (!p.success) throw new HttpError(400, "validation_failed", p.error.issues[0]?.message ?? "bad edit");
        return p.data;
      });
      return this.applyEdits(g, s, edits, this.members.get(member)?.name);
    });
  }

  putSong(token: string | null, band: string, id: string, patch: SongPatch, key: string | null): SongWriteResponse {
    const { g, member } = this.access(token, band, true);
    return this.idempotent(key, member, { band, id, patch }, () => {
      if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) throw new HttpError(400, "validation_failed", "Bad song id");
      if (g.removedSongs.has(id)) throw new HttpError(409, "id_taken", "That song was removed");
      const fields = patch?.fields;
      if (!fields || typeof fields !== "object") throw new HttpError(400, "validation_failed", "fields is required");
      for (const k of Object.keys(fields))
        if (!SONG_FIELD_NAMES.includes(k as never)) throw new HttpError(400, "validation_failed", `Unknown field ${k}`);
      const prev = g.songs.get(id);
      if (!prev && g.songs.size >= SONGS_MAX) throw new HttpError(400, "limit_reached", "2000 songs is the most a band can have");
      const merged: Record<string, unknown> = { ...(prev ?? {}) };
      for (const [k, v] of Object.entries(fields)) {
        if (v === null) delete merged[k];
        else merged[k] = v;
      }
      const checked = SongFieldsSchema.safeParse(stripMeta(merged));
      if (!checked.success)
        throw new HttpError(400, "validation_failed", `${checked.error.issues[0]?.path.join(".")}: ${checked.error.issues[0]?.message}`);
      const name = this.members.get(member)?.name;
      const at = this.now().toISOString();
      const version = (prev?.version ?? 0) + 1;
      const changes = g.fieldChanges.get(id) ?? {};
      const overwrote: Overwrite[] = [];
      for (const k of Object.keys(fields)) {
        const before = prev ? (prev as Record<string, unknown>)[k] : undefined;
        const after = merged[k];
        if (JSON.stringify(before) === JSON.stringify(after)) continue;
        const last = changes[k];
        if (prev && patch.base_version !== undefined && last && last.version > patch.base_version && last.by !== name)
          overwrote.push({ field: k, previous: before ?? null, by: last.by, at: last.at });
        changes[k] = { version, by: name, at };
      }
      g.fieldChanges.set(id, changes);
      const song: Song = { ...checked.data, id, version, updated_at: at, updated_by: name };
      g.songs.set(id, song);
      this.logChange(g, "song", id);
      return { song, overwrote };
    });
  }

  removeSong(token: string | null, band: string, id: string, key: string | null) {
    const { g, member } = this.access(token, band, true);
    this.idempotent(key, member, { band, id, remove: true }, () => {
      if (!g.songs.has(id)) throw new HttpError(404, "not_found", "No such song");
      g.songs.delete(id);
      g.removedSongs.add(id);
      this.logChange(g, "song_removed", id);
      return null;
    });
  }

  // --- Inside -----------------------------------------------------------------------------------

  private applyEdits(g: Group, s: Setlist, edits: ListEdit[], by?: string): SetlistEditResponse {
    const { rows, applied } = applyListEdits(s.rows, edits);
    if (!applied.some(Boolean)) return { setlist: s, applied };
    const next: Setlist = { ...s, rows: rows as ListRow[], rev: s.rev + 1, updated_at: this.now().toISOString(), updated_by: by };
    g.setlists.set(s.id, next);
    this.logChange(g, "setlist", s.id);
    return { setlist: next, applied };
  }

  private idempotent<T>(key: string | null, member: string, body: unknown, run: () => T): T {
    if (!key) throw new HttpError(400, "validation_failed", "Idempotency-Key header is required");
    const k = `${member}:${key}`;
    const text = JSON.stringify(body);
    const seen = this.idem.get(k);
    if (seen) {
      if (seen.body !== text) throw new HttpError(422, "idempotency_mismatch", "That key was used for another request");
      return seen.result as T;
    }
    const result = run();
    this.idem.set(k, { body: text, result });
    return result;
  }

  private logChange(g: Group, kind: Change["kind"], id: string) {
    this.n += 1;
    g.log.push({ n: this.n, kind, id });
  }

  private group(id: string): Group {
    const g = this.groups.get(id);
    if (!g) throw new Error(`no group ${id}`);
    return g;
  }

  private memberOf(token: string | null) {
    const id = token ? this.tokens.get(token) : undefined;
    const m = id ? this.members.get(id) : undefined;
    if (!m) throw new HttpError(401, "unauthorized", "Link this device again with /songbook");
    return m;
  }

  private access(token: string | null, band: string, write = false) {
    const member = this.memberOf(token).id;
    const g = this.groups.get(band);
    if (!g || !g.members.has(member)) throw new HttpError(404, "not_found", "No such band");
    if (write && g.guests.has(member)) throw new HttpError(403, "read_only", "Guests can read but not change");
    return { g, member };
  }

  private bandFor(g: Group, member: string): Band {
    return { id: g.id, title: g.title, role: g.guests.has(member) ? "guest" : "member" };
  }
}

function stripMeta(o: Record<string, unknown>) {
  const { id: _id, version: _v, updated_at: _u, updated_by: _b, ...rest } = o;
  return rest;
}
