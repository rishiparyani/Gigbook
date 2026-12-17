import { describe, expect, it } from "vitest";
import { DEMO_SETLISTS, DEMO_SONGS } from "../src/demo/seed";
import { gigPages, setDuration, setlistSteps } from "../src/model/setlist";

const songs = Object.fromEntries(DEMO_SONGS.map((s) => [s.id, s]));

describe("setlist pages", () => {
  it("opens medleys into their parts, keeps breaks, numbers rows", () => {
    const pages = gigPages(DEMO_SETLISTS[0]!, songs);
    expect(
      pages.map((p) => (p.kind === "song" ? `${p.number}${p.medley ? `.${p.medley.index + 1}` : ""} ${p.title}` : `— ${p.title}`)),
    ).toEqual([
      "1 Monsoon Highway",
      "2 Paper Lanterns",
      "3.1 Brass & Bicycles",
      "3.2 Firefly Waltz",
      "— Break · 15 min",
      "4 Late Train Home",
      "5 Monsoon Highway",
    ]);
  });

  it("plays a song in the setlist's key", () => {
    const pages = gigPages(DEMO_SETLISTS[1]!, songs);
    const p = pages[0]!;
    expect(p.kind === "song" && p.playKey).toBe("Em");
    expect(setlistSteps(p as never)).toBe(2);
    expect(pages[2]!.kind === "song" && pages[2]!.song).toBeUndefined();
  });

  it("matches rows without a song id by title", () => {
    const set = { ...DEMO_SETLISTS[0]!, rows: [{ id: "a", title: "the late train home" }] };
    const p = gigPages(set, songs)[0]!;
    expect(p.kind === "song" && p.song?.title).toBe("Late Train Home");
  });

  it("adds up the set's length, leaving out spares", () => {
    expect(setDuration(DEMO_SETLISTS[0]!, songs)).toEqual({ total: 222 + 260 + 185 + 150 + 240, unknown: 0 });
  });
});
