// From a setlist's rows to what's played: rows matched to band songs, medleys opened into their
// parts, breaks kept, and the key each song is played in tonight.
import { isDivider, type ListRow, type Setlist, type Song, type Step } from "../api/contract";
import { stepsBetween } from "../music/chordpro";

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^(the|a|an)\s+/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function songIndex(songs: Record<string, Song>) {
  const byTitle = new Map<string, Song>();
  for (const s of Object.values(songs)) if (!byTitle.has(norm(s.title))) byTitle.set(norm(s.title), s);
  return (ref: { song_id?: string; title: string }): Song | undefined =>
    (ref.song_id ? songs[ref.song_id] : undefined) ?? byTitle.get(norm(ref.title));
}

export type GigPage =
  | { kind: "break"; key: string; rowId: string; title: string }
  | {
      kind: "song";
      key: string;
      rowId: string;
      /** The number shown on the setlist (1, 2, 3…; a medley's parts share theirs). */
      number: number;
      title: string;
      sub?: string;
      note?: string;
      /** The key tonight, from the setlist (or the song's own). */
      playKey?: string;
      song?: Song;
      medley?: { title: string; index: number; count: number };
      spare?: boolean;
      /** Tonight's arrangement from the row (wins over the song's). */
      steps?: Step[];
    };

export function gigPages(setlist: Setlist, songs: Record<string, Song>): GigPage[] {
  const find = songIndex(songs);
  const pages: GigPage[] = [];
  let n = 0;
  for (const row of setlist.rows) {
    if (isDivider(row)) {
      pages.push({ kind: "break", key: row.id, rowId: row.id, title: row.divider });
      continue;
    }
    n += 1;
    if (row.parts?.length) {
      row.parts.forEach((p, i) => {
        const song = find(p);
        pages.push({
          kind: "song",
          key: `${row.id}#${i}`,
          rowId: row.id,
          number: n,
          title: p.title,
          sub: p.sub ?? song?.artist,
          note: [i === 0 ? row.note : undefined, p.note].filter(Boolean).join(" · ") || undefined,
          playKey: p.tag || song?.key,
          song,
          medley: { title: row.title, index: i, count: row.parts!.length },
          spare: row.spare,
          steps: p.steps ?? row.steps,
        });
      });
      continue;
    }
    const song = find(row);
    pages.push({
      kind: "song",
      key: row.id,
      rowId: row.id,
      number: n,
      title: row.title,
      sub: row.sub ?? song?.artist,
      note: row.note,
      playKey: row.tag || song?.key,
      song,
      spare: row.spare,
      steps: row.steps,
    });
  }
  return pages;
}

/** Semitones from the song's written key to tonight's key (0 when either is unknown). */
export function setlistSteps(page: { playKey?: string; song?: Song }): number {
  if (!page.song?.key || !page.playKey) return 0;
  return stepsBetween(page.song.key, page.playKey) ?? 0;
}

export function rowSummary(row: ListRow, songs: Record<string, Song>) {
  if (isDivider(row)) return null;
  const find = songIndex(songs);
  if (row.parts?.length) {
    const ss = row.parts.map((p) => find(p));
    return {
      duration: ss.every((s) => s?.duration_s) ? ss.reduce((a, s) => a + (s!.duration_s ?? 0), 0) : undefined,
      linked: ss.every(Boolean),
    };
  }
  const s = find(row);
  return { duration: s?.duration_s, linked: !!s, song: s };
}

export function setDuration(setlist: Setlist, songs: Record<string, Song>) {
  let total = 0;
  let unknown = 0;
  for (const r of setlist.rows) {
    const s = rowSummary(r, songs);
    if (!s || isDivider(r)) continue;
    if (r.spare) continue;
    if (s.duration) total += s.duration;
    else unknown += 1;
  }
  return { total, unknown };
}

export const fmtDuration = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h} h ${m} min` : `${m}:${String(sec).padStart(2, "0")}`;
};

export const fmtGigDate = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

/** A set's length: "58 min", "1 h 12 min". */
export const fmtTotal = (s: number) => {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
