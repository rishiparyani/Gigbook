// Saving a band's data a piece at a time: each song and setlist is its own row, so changing one
// song doesn't rewrite a library of charts.
import type { Setlist, Song } from "../api/contract";
import type { BandData } from "../sync/engine";
import { kv } from "./kv";

const prefix = (band: string) => `band:${band}:`;

export function loadBand(bandId: string): BandData | null {
  const rows = kv.getPrefix(prefix(bandId));
  if (!rows.length) return null;
  let meta: Omit<BandData, "songs" | "setlists"> | null = null;
  const songs: Record<string, Song> = {};
  const setlists: Record<string, Setlist> = {};
  for (const [k, v] of rows) {
    const rest = k.slice(prefix(bandId).length);
    try {
      if (rest === "meta") meta = JSON.parse(v);
      else if (rest.startsWith("song:")) songs[rest.slice(5)] = JSON.parse(v);
      else if (rest.startsWith("setlist:")) setlists[rest.slice(8)] = JSON.parse(v);
    } catch {
      // A broken row: skip it; the next sync brings it back.
    }
  }
  return meta ? { ...meta, songs, setlists } : null;
}

/** Writes what changed between `prev` (as last saved) and `next`. */
export function saveBand(prev: BandData | null, next: BandData) {
  const p = prefix(next.band.id);
  const out: [string, string | null][] = [];
  const { songs, setlists, ...meta } = next;
  if (!prev || metaChanged(prev, next)) out.push([p + "meta", JSON.stringify(meta)]);
  diff(prev?.songs ?? {}, songs, (id, v) => out.push([`${p}song:${id}`, v === null ? null : JSON.stringify(v)]));
  diff(prev?.setlists ?? {}, setlists, (id, v) => out.push([`${p}setlist:${id}`, v === null ? null : JSON.stringify(v)]));
  kv.write(out);
}

export function deleteBand(bandId: string) {
  kv.write(kv.getPrefix(prefix(bandId)).map(([k]) => [k, null]));
}

function metaChanged(a: BandData, b: BandData) {
  return a.band !== b.band || a.cursor !== b.cursor || a.outbox !== b.outbox || a.lastSyncedAt !== b.lastSyncedAt || a.local !== b.local;
}

function diff<T>(a: Record<string, T>, b: Record<string, T>, put: (id: string, v: T | null) => void) {
  if (a === b) return;
  for (const [id, v] of Object.entries(b)) if (a[id] !== v) put(id, v);
  for (const id of Object.keys(a)) if (!(id in b)) put(id, null);
}
