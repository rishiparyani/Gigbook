import type { Song } from "../api/contract";

const sortKey = (t: string) => t.toLowerCase().replace(/^(the|a|an)\s+/, "");

/** By title, ignoring a leading The / A / An (as the Gigspree song library sorts). */
export const sortSongs = (songs: Song[]) => [...songs].sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)));

/** Every word typed starts a word of the title, artist or tags ("lat tra" finds "Late Train Home"). */
export function matchesSearch(song: Song, q: string) {
  const want = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!want.length) return true;
  const words = [song.title, song.artist ?? "", ...(song.tags ?? [])]
    .join(" ")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u);
  return want.every((w) => words.some((x) => x.startsWith(w)));
}
