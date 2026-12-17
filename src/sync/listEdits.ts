// Applying a setlist edit. The same rule as the Telegram page's `applyListEdit`
// (assistant repo, apps/worker/src/core/telegram/pages.ts), so an edit the app shows at once is
// the edit the server will make, wherever the list stands by then.
import { ROWS_MAX, type ListEdit, type ListRow } from "../api/contract";

/** The rows after a change, or null when it changes nothing (the row is gone, already there, already so). */
export function applyListEdit(rows: ListRow[], edit: ListEdit): ListRow[] | null {
  const at = (id: string) => rows.findIndex((r) => r.id === id);
  const place = (rest: ListRow[], row: ListRow, after: string | null) => {
    const i = after === null ? -1 : rest.findIndex((r) => r.id === after);
    // The row it was to follow is gone: it goes last.
    const to = after !== null && i < 0 ? rest.length : i + 1;
    return [...rest.slice(0, to), row, ...rest.slice(to)];
  };
  if (edit.kind === "move") {
    const i = at(edit.id);
    if (i < 0 || edit.after === edit.id) return null;
    const next = place(
      rows.filter((r) => r.id !== edit.id),
      rows[i]!,
      edit.after,
    );
    return next.every((r, k) => r.id === rows[k]!.id) ? null : next;
  }
  if (edit.kind === "set") {
    const i = at(edit.row.id);
    if (i < 0 || JSON.stringify(rows[i]) === JSON.stringify(edit.row)) return null;
    return rows.map((r, k) => (k === i ? edit.row : r));
  }
  if (edit.kind === "add") {
    if (at(edit.row.id) >= 0 || rows.length >= ROWS_MAX) return null;
    return place(rows, edit.row, edit.after);
  }
  return at(edit.id) < 0 ? null : rows.filter((r) => r.id !== edit.id);
}

/** Applies edits in order, skipping those that change nothing. */
export function applyListEdits(rows: ListRow[], edits: ListEdit[]): { rows: ListRow[]; applied: boolean[] } {
  const applied: boolean[] = [];
  let cur = rows;
  for (const e of edits) {
    const next = applyListEdit(cur, e);
    applied.push(next !== null);
    if (next) cur = next;
  }
  return { rows: cur, applied };
}

/** The edit that moves row `id` to position `to` (0-based) in `rows`. */
export function moveTo(rows: ListRow[], id: string, to: number): ListEdit {
  const rest = rows.filter((r) => r.id !== id);
  const clamped = Math.max(0, Math.min(to, rest.length));
  return { kind: "move", id, after: clamped === 0 ? null : rest[clamped - 1]!.id };
}
