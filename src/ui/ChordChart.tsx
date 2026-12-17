// A chord chart, drawn for reading at arm's length: chords above the word they fall on, lines
// that wrap on narrow screens without losing which word a chord belongs to.
import { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { parseChart, transposeChart, type ChartLine } from "../music/chordpro";
import type { Theme } from "./theme";

interface Props {
  chart: string;
  /** Semitones to move every chord. */
  steps: number;
  /** The key the chords end up in (picks sharps or flats). */
  toKey?: string | null;
  fontSize: number;
  showChords: boolean;
  theme: Theme;
}

type Cell = { chord: string | null; text: string };

/** Splits a lyric line into cells of one word each, the chord on the word it starts on. */
function cells(parts: { chord: string | null; text: string }[]): Cell[] {
  const out: Cell[] = [];
  for (const p of parts) {
    const words = p.text.match(/\S+\s*|\s+/g) ?? [""];
    words.forEach((w, i) => out.push({ chord: i === 0 ? p.chord : null, text: w }));
  }
  return out;
}

export const ChordChart = memo(function ChordChart({ chart, steps, toKey, fontSize, showChords, theme }: Props) {
  const lines = useMemo(() => transposeChart(parseChart(chart), steps, toKey), [chart, steps, toKey]);
  const s = useMemo(() => styles(theme, fontSize), [theme, fontSize]);
  return (
    <View accessibilityRole="text">
      {lines.map((l, i) => (
        <Line key={i} line={l} s={s} showChords={showChords} />
      ))}
    </View>
  );
});

function Line({ line, s, showChords }: { line: ChartLine; s: ReturnType<typeof styles>; showChords: boolean }) {
  if (line.type === "blank") return <View style={s.blank} />;
  if (line.type === "section") return <Text style={s.section}>{line.text}</Text>;
  if (line.type === "comment") return <Text style={s.comment}>{line.text}</Text>;
  const hasChords = showChords && line.parts.some((p) => p.chord);
  const hasWords = line.parts.some((p) => p.text.trim());
  if (!hasChords) {
    const words = line.parts.map((p) => p.text).join("");
    return words.trim() ? <Text style={s.lyric}>{words}</Text> : null;
  }
  if (!hasWords) {
    // Chords on their own: an intro, a riff, a turnaround.
    return (
      <Text style={s.chordOnly}>
        {line.parts
          .filter((p) => p.chord)
          .map((p) => p.chord)
          .join("   ")}
      </Text>
    );
  }
  return (
    <View style={s.row}>
      {cells(line.parts).map((c, i) => (
        <View key={i} style={s.cell}>
          <Text style={s.chord}>{c.chord ? c.chord + " " : " "}</Text>
          <Text style={s.lyric}>{c.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = (t: Theme, size: number) =>
  StyleSheet.create({
    row: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", marginBottom: size * 0.25 },
    cell: { flexDirection: "column" },
    chord: { color: t.chord, fontSize: size * 0.9, fontWeight: "700", lineHeight: size * 1.15 },
    chordOnly: { color: t.chord, fontSize: size * 0.95, fontWeight: "700", marginBottom: size * 0.35, lineHeight: size * 1.3 },
    lyric: { color: t.text, fontSize: size, lineHeight: size * 1.35 },
    section: {
      color: t.section,
      fontSize: size * 0.72,
      fontWeight: "800",
      letterSpacing: 1.2,
      textTransform: "uppercase",
      marginTop: size * 0.6,
      marginBottom: size * 0.3,
    },
    comment: { color: t.dim, fontSize: size * 0.78, fontStyle: "italic", marginVertical: size * 0.25 },
    blank: { height: size * 0.7 },
  });
