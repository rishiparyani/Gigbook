import { openDatabaseSync } from "expo-sqlite";
import type { KV } from "./kv";

export type { KV } from "./kv";

const db = openDatabaseSync("gigbook.db");
db.execSync("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);");

export const kv: KV = {
  getPrefix(prefix) {
    // Prefixes are ours ("band:<id>:"), never typed by people, so no LIKE wildcards in them.
    return db
      .getAllSync<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k >= ? AND k < ?", prefix, prefix + "\uffff")
      .map((r) => [r.k, r.v]);
  },
  get(key) {
    return db.getFirstSync<{ v: string }>("SELECT v FROM kv WHERE k = ?", key)?.v ?? null;
  },
  write(entries) {
    if (!entries.length) return;
    db.withTransactionSync(() => {
      for (const [k, v] of entries) {
        if (v === null) db.runSync("DELETE FROM kv WHERE k = ?", k);
        else db.runSync("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", k, v);
      }
    });
  },
};
