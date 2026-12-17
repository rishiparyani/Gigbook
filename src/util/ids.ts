// Ids made on the device: time-sortable (like a ULID) so new songs sort by creation, and random
// enough that two phones never pick the same one. Not secrets.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function randomValues(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(out);
  for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

export function newId(now = Date.now()): string {
  let time = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const rand = [...randomValues(16)].map((b) => ALPHABET[b % 32]).join("");
  return time + rand;
}

/** A short id for a setlist row (the page allows 1–32 of letters, digits, - and _). */
export const newRowId = () => "r" + newId().slice(-12).toLowerCase();
