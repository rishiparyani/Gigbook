import { describe, expect, it } from "vitest";
import type { ListRow } from "../src/api/contract";
import { applyListEdit, applyListEdits, moveTo } from "../src/sync/listEdits";

const rows = (...ids: string[]): ListRow[] => ids.map((id) => ({ id, title: id.toUpperCase() }));
const ids = (r: ListRow[] | null) => r?.map((x) => x.id);

describe("setlist edits", () => {
  it("moves, adds, sets and removes by row id", () => {
    expect(ids(applyListEdit(rows("a", "b", "c"), { kind: "move", id: "c", after: null }))).toEqual(["c", "a", "b"]);
    expect(ids(applyListEdit(rows("a", "b"), { kind: "add", row: { id: "x", title: "X" }, after: "a" }))).toEqual(["a", "x", "b"]);
    expect(applyListEdit(rows("a"), { kind: "set", row: { id: "a", title: "New" } })?.[0]).toEqual({ id: "a", title: "New" });
    expect(ids(applyListEdit(rows("a", "b"), { kind: "remove", id: "a" }))).toEqual(["b"]);
  });

  it("reports edits that change nothing", () => {
    expect(applyListEdit(rows("a", "b"), { kind: "move", id: "b", after: "a" })).toBeNull();
    expect(applyListEdit(rows("a"), { kind: "remove", id: "zz" })).toBeNull();
    expect(applyListEdit(rows("a"), { kind: "add", row: { id: "a", title: "A" }, after: null })).toBeNull();
  });

  it("lands two people's edits made at once, in either order", () => {
    const start = rows("a", "b", "c", "d");
    const mine = [moveTo(start, "d", 0)];
    const theirs = [
      { kind: "remove" as const, id: "b" },
      { kind: "add" as const, row: { id: "e", title: "E" }, after: "c" },
    ];
    const one = applyListEdits(applyListEdits(start, mine).rows, theirs).rows;
    const two = applyListEdits(applyListEdits(start, theirs).rows, mine).rows;
    expect(ids(one)).toEqual(["d", "a", "c", "e"]);
    expect(ids(two)).toEqual(ids(one));
  });

  it("puts a row last when the row it was to follow is gone", () => {
    expect(ids(applyListEdit(rows("a", "b"), { kind: "add", row: { id: "x", title: "X" }, after: "gone" }))).toEqual(["a", "b", "x"]);
  });
});
