// A song as read on stage: its facts, the band's arrangement and notes, and the chart in the key
// it's played in. Used by the song screen, the iPad split view and gig mode.
import { useStageAwake } from "./useStageAwake";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import type { Song, Step } from "../api/contract";
import { capoShapeKey, transposeKey } from "../music/chordpro";
import { fmtDuration } from "../model/setlist";
import { setSetting, setTranspose, useApp } from "../state/store";
import { ChordChart } from "./ChordChart";
import { IconButton, Pill } from "./kit";
import { RADIUS, useTheme, type Theme } from "./theme";

export const MIN_FONT = 14;
export const MAX_FONT = 44;

/** What to show for a song: the steps from its written key, the key that gives, and capo shapes. */
export function useKeyPlan(song: Song | undefined, setlistSteps = 0) {
  const extra = useApp((s) => (song ? (s.transpose[song.id] ?? 0) : 0));
  const capoShapes = useApp((s) => s.settings.capoShapes);
  const steps = setlistSteps + extra;
  const soundingKey = song?.key ? transposeKey(song.key, steps) : undefined;
  const capo = song?.capo ?? 0;
  const useShapes = capoShapes && capo > 0;
  return {
    extra,
    steps: useShapes ? steps - capo : steps,
    soundingKey,
    chartKey: useShapes && soundingKey ? capoShapeKey(soundingKey, capo) : soundingKey,
    capo,
    useShapes,
  };
}

export function SongFacts({ song, plan, playNote }: { song: Song; plan: ReturnType<typeof useKeyPlan>; playNote?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
      {plan.soundingKey ? (
        <Pill color={t.chord}>
          {song.key && plan.soundingKey !== song.key ? `${plan.soundingKey} (written ${song.key})` : plan.soundingKey}
        </Pill>
      ) : null}
      {plan.capo ? <Pill>{plan.useShapes ? `Capo ${plan.capo} · ${plan.chartKey} shapes` : `Capo ${plan.capo}`}</Pill> : null}
      {song.tempo_bpm ? <Pill>{song.tempo_bpm} bpm</Pill> : null}
      {song.duration_s ? <Pill>{fmtDuration(song.duration_s)}</Pill> : null}
      {playNote ? <Pill color={t.warn}>{playNote}</Pill> : null}
    </View>
  );
}

/** The song's arrangement and notes; a setlist row's own steps for tonight take the arrangement's place. */
export function SongNotes({ song, fontSize, steps }: { song?: Song; fontSize: number; steps?: Step[] }) {
  const t = useTheme();
  const s = notesStyles(t, fontSize);
  const tonight = steps?.length ? steps : undefined;
  if (!tonight && !song?.arrangement && !song?.notes) return null;
  return (
    <View style={s.box}>
      {tonight ? (
        <View style={{ gap: 4 }}>
          <Text style={s.label}>Tonight</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {tonight.map((st, i) => (
              <Text key={i} style={[s.body, { backgroundColor: t.surface2, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }]}>
                {st.name}
                {st.note ? <Text style={{ color: t.dim }}>{` – ${st.note}`}</Text> : null}
              </Text>
            ))}
          </View>
        </View>
      ) : song?.arrangement ? (
        <View style={{ gap: 2 }}>
          <Text style={s.label}>Arrangement</Text>
          <Text style={s.body}>{song.arrangement}</Text>
        </View>
      ) : null}
      {song?.notes ? (
        <View style={{ gap: 2 }}>
          <Text style={s.label}>Notes</Text>
          <Text style={s.body}>{song.notes}</Text>
        </View>
      ) : null}
    </View>
  );
}

const notesStyles = (t: Theme, size: number) =>
  StyleSheet.create({
    box: { backgroundColor: t.surface, borderRadius: RADIUS, padding: 14, gap: 10, borderLeftWidth: 3, borderLeftColor: t.section },
    label: { color: t.section, fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
    body: { color: t.text, fontSize: Math.max(15, size * 0.72), lineHeight: Math.max(15, size * 0.72) * 1.35 },
  });

/** Transpose, text size, chords on/off, auto-scroll: the bar over a song. */
export function SongTools({
  song,
  plan,
  scroll,
}: {
  song: Song;
  plan: ReturnType<typeof useKeyPlan>;
  scroll?: ReturnType<typeof useAutoScroll>;
}) {
  const t = useTheme();
  const fontSize = useApp((s) => s.settings.fontSize);
  const showChords = useApp((s) => s.settings.showChords);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
      <IconButton icon="remove" label="Transpose down a semitone" onPress={() => setTranspose(song.id, plan.extra - 1)} />
      <Text
        accessibilityLabel={`Transposed ${plan.extra} semitones`}
        style={{ color: plan.extra ? t.chord : t.dim, minWidth: 34, textAlign: "center", fontWeight: "800", fontSize: 16 }}
        onPress={() => setTranspose(song.id, 0)}
      >
        {plan.extra > 0 ? `+${plan.extra}` : plan.extra}
      </Text>
      <IconButton icon="add" label="Transpose up a semitone" onPress={() => setTranspose(song.id, plan.extra + 1)} />
      <View style={{ width: 1, height: 28, backgroundColor: t.border, marginHorizontal: 4 }} />
      <IconButton
        icon="text"
        size={18}
        label="Smaller text"
        disabled={fontSize <= MIN_FONT}
        onPress={() => setSetting("fontSize", Math.max(MIN_FONT, fontSize - 2))}
      />
      <IconButton
        icon="text"
        size={28}
        label="Bigger text"
        disabled={fontSize >= MAX_FONT}
        onPress={() => setSetting("fontSize", Math.min(MAX_FONT, fontSize + 2))}
      />
      <IconButton
        icon="musical-notes"
        label={showChords ? "Hide chords (lyrics only)" : "Show chords"}
        active={showChords}
        onPress={() => setSetting("showChords", !showChords)}
      />
      {scroll ? (
        <>
          <View style={{ width: 1, height: 28, backgroundColor: t.border, marginHorizontal: 4 }} />
          <IconButton
            icon={scroll.playing ? "pause" : "play"}
            label={scroll.playing ? "Stop scrolling" : "Scroll by itself"}
            active={scroll.playing}
            onPress={scroll.toggle}
          />
          <IconButton icon="play-back" size={18} label="Scroll slower" onPress={() => scroll.faster(-1)} />
          <Text style={{ color: t.dim, fontSize: 13, minWidth: 34, textAlign: "center" }}>{Math.round(scroll.speed * 100)}%</Text>
          <IconButton icon="play-forward" size={18} label="Scroll faster" onPress={() => scroll.faster(1)} />
        </>
      ) : null}
    </View>
  );
}

/**
 * Scrolling a song by itself: the whole chart passes in about the song's length (or at a steady
 * pace when it has none). Any touch on the chart pauses it.
 */
export function useAutoScroll(ref: RefObject<ScrollViewInstance | null>, durationS?: number) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const y = useRef(0);
  const content = useRef(0);
  const view = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      const room = content.current - view.current;
      if (room <= 0) return;
      const pxPerS = durationS ? room / (durationS * 0.85) : 28;
      const next = Math.min(room, y.current + pxPerS * speed * dt);
      y.current = next;
      ref.current?.scrollTo({ y: next, animated: false });
      if (next >= room) setPlaying(false);
    }, 50);
    return () => clearInterval(id);
  }, [playing, speed, durationS, ref]);
  return {
    playing,
    speed,
    toggle: useCallback(() => setPlaying((p) => !p), []),
    stop: useCallback(() => setPlaying(false), []),
    faster: useCallback((d: number) => setSpeed((s) => Math.max(0.25, Math.min(3, Math.round((s + d * 0.1) * 100) / 100))), []),
    onScroll: useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
      y.current = e.nativeEvent.contentOffset.y;
      view.current = e.nativeEvent.layoutMeasurement.height;
      content.current = e.nativeEvent.contentSize.height;
    }, []),
    onLayout: useCallback((h: number) => (view.current = h), []),
    onContentSize: useCallback((h: number) => (content.current = h), []),
    /** Where the chart is now, and how far it can go (for page turners). */
    position: () => ({ y: y.current, room: Math.max(0, content.current - view.current), page: view.current }),
  };
}

/** The whole song, scrollable, with its tools. */
export function SongBody({
  song,
  setlistSteps = 0,
  playNote,
  header,
}: {
  song: Song;
  setlistSteps?: number;
  playNote?: string;
  header?: React.ReactNode;
}) {
  useStageAwake();
  const t = useTheme();
  const fontSize = useApp((s) => s.settings.fontSize);
  const showChords = useApp((s) => s.settings.showChords);
  const plan = useKeyPlan(song, setlistSteps);
  const ref = useRef<ScrollViewInstance>(null);
  const scroll = useAutoScroll(ref, song.duration_s);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border }}>
        <SongTools song={song} plan={plan} scroll={scroll} />
      </View>
      <ScrollView
        ref={ref}
        onScroll={scroll.onScroll}
        scrollEventThrottle={32}
        onTouchStart={scroll.playing ? scroll.stop : undefined}
        onLayout={(e) => scroll.onLayout(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => scroll.onContentSize(h)}
        contentContainerStyle={{ padding: 20, paddingBottom: 160, gap: 16, maxWidth: 1100, width: "100%", alignSelf: "center" }}
      >
        {header}
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: Math.max(26, fontSize * 1.2), fontWeight: "800" }}>
            {song.title}
          </Text>
          {song.artist ? <Text style={{ color: t.dim, fontSize: 17 }}>{song.artist}</Text> : null}
        </View>
        <SongFacts song={song} plan={plan} playNote={playNote} />
        <SongNotes song={song} fontSize={fontSize} />
        {song.chart ? (
          <ChordChart chart={song.chart} steps={plan.steps} toKey={plan.chartKey} fontSize={fontSize} showChords={showChords} theme={t} />
        ) : (
          <Text style={{ color: t.faint, fontSize: 16 }}>No chart yet.</Text>
        )}
        {Platform.OS === "web" ? <View style={{ height: 1 }} /> : null}
      </ScrollView>
    </View>
  );
}
