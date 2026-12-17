import { describe, expect, it } from "vitest";
import {
  capoShapeKey,
  chartMeta,
  chordsOverLyricsToChordPro,
  chordsUsed,
  parseChart,
  stepsBetween,
  transposeChart,
  transposeChord,
  transposeKey,
} from "../src/music/chordpro";

describe("chord charts", () => {
  it("reads chords inside lyrics, sections and comments", () => {
    const lines = parseChart("{c: Intro}\n{soc}\n[G]Ride the [D/F#]road\n\n[Chorus]\nVerse 2:\n{eoc}");
    expect(lines[0]).toEqual({ type: "comment", text: "Intro" });
    expect(lines[1]).toEqual({ type: "section", text: "Chorus" });
    expect(lines[2]).toEqual({
      type: "lyric",
      parts: [
        { chord: "G", text: "Ride the " },
        { chord: "D/F#", text: "road" },
      ],
    });
    expect(lines.filter((l) => l.type === "section").map((l) => (l as { text: string }).text)).toEqual(["Chorus", "Chorus", "Verse 2"]);
  });

  it("turns chords above lyrics into ChordPro", () => {
    expect(chordsOverLyricsToChordPro("G     D\nHello there friend")).toBe("[G]Hello [D]there friend");
  });

  it("transposes chords and keys with the spelling musicians use", () => {
    expect(transposeKey("G", 2)).toBe("A");
    expect(transposeKey("A", 1)).toBe("Bb");
    expect(transposeKey("Dm", 2)).toBe("Em");
    expect(transposeChord("F#m7b5", 1, "G")).toBe("Gm7b5");
    expect(transposeChord("D/F#", -2, "C")).toBe("C/E");
    expect(transposeChord("C", 1, "Db")).toBe("Db");
    const moved = transposeChart(parseChart("[G]a [Em]b"), 3, "Bb");
    expect(chordsUsed(moved)).toEqual(["Bb", "Gm"]);
  });

  it("measures the steps between keys the short way round", () => {
    expect(stepsBetween("G", "A")).toBe(2);
    expect(stepsBetween("A", "G")).toBe(-2);
    expect(stepsBetween("C", "F#")).toBe(6);
    expect(stepsBetween("Dm", "Em")).toBe(2);
    expect(stepsBetween("G", "nope")).toBeNull();
  });

  it("reads song facts from directives and works out capo shapes", () => {
    expect(chartMeta("{title: X}\n{key: E}\n{capo: 2}\n{tempo: 84}")).toEqual({ title: "X", key: "E", capo: 2, tempo: 84 });
    expect(capoShapeKey("E", 2)).toBe("D");
    expect(capoShapeKey("G", 0)).toBe("G");
  });
});
