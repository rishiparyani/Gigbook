// The device's own copy, as keys and values. Native: SQLite (kv.native.ts). Web (previews and the
// web build): localStorage. Values are JSON text.
export interface KV {
  getPrefix(prefix: string): [string, string][];
  get(key: string): string | null;
  /** Writes and deletes in one go (a transaction on SQLite). `null` deletes. */
  write(entries: [string, string | null][]): void;
}

class WebKV implements KV {
  private get ls(): Storage | null {
    return typeof localStorage === "undefined" ? null : localStorage;
  }
  getPrefix(prefix: string): [string, string][] {
    const ls = this.ls;
    if (!ls) return [];
    const out: [string, string][] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k?.startsWith(prefix)) out.push([k, ls.getItem(k)!]);
    }
    return out;
  }
  get(key: string) {
    return this.ls?.getItem(key) ?? null;
  }
  write(entries: [string, string | null][]) {
    const ls = this.ls;
    if (!ls) return;
    for (const [k, v] of entries) {
      if (v === null) ls.removeItem(k);
      else ls.setItem(k, v);
    }
  }
}

export const kv: KV = new WebKV();
