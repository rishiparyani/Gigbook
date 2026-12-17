// Making or changing a band song. Saved for everyone in the band (through the outbox when offline).
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import type { SongFields } from "../../api/contract";
import { chartMeta, chordsOverLyricsToChordPro, looksLikeChordsOverLyrics } from "../../music/chordpro";
import { patchSong, removeSong, useBand } from "../../state/store";
import { diffSong } from "../../sync/engine";
import { newId } from "../../util/ids";
import { Button, Field } from "../../ui/kit";
import { MONO, useTheme } from "../../ui/theme";

const KEY = /^([A-G][#b]?m?)?$/;
const toInt = (s: string) => (s.trim() === "" ? undefined : Number.parseInt(s, 10));
const fmtDur = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const parseDur = (s: string) => {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(s.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return s.trim() ? NaN : undefined;
};

export default function EditSong() {
  const t = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const { view, canEdit } = useBand();
  const id = useMemo(() => params.id ?? newId(), [params.id]);
  const existing = view?.songs[id];
  const [f, setF] = useState({
    title: existing?.title ?? "",
    artist: existing?.artist ?? "",
    key: existing?.key ?? "",
    tempo: existing?.tempo_bpm ? String(existing.tempo_bpm) : "",
    capo: existing?.capo ? String(existing.capo) : "",
    duration: fmtDur(existing?.duration_s),
    arrangement: existing?.arrangement ?? "",
    notes: existing?.notes ?? "",
    chart: existing?.chart ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const save = () => {
    const key = f.key.trim().replace(/^([a-g])/, (c) => c.toUpperCase());
    const duration = parseDur(f.duration);
    const tempo = toInt(f.tempo);
    const capo = toInt(f.capo);
    if (!f.title.trim()) return setError("A song needs a title.");
    if (!KEY.test(key)) return setError("Key: a note and an optional m, like G, F#m or Bb.");
    if (tempo !== undefined && !(tempo >= 20 && tempo <= 400)) return setError("Tempo: 20 to 400 bpm.");
    if (capo !== undefined && !(capo >= 0 && capo <= 12)) return setError("Capo: 0 to 12.");
    if (Number.isNaN(duration)) return setError("Length: minutes and seconds, like 3:45.");
    const next: Partial<SongFields> = {
      title: f.title.trim(),
      artist: f.artist.trim() || undefined,
      key: key || undefined,
      tempo_bpm: tempo,
      capo: capo || undefined,
      duration_s: duration,
      arrangement: f.arrangement.trim() || undefined,
      notes: f.notes.trim() || undefined,
      chart: f.chart.replace(/\s+$/, "") || undefined,
    };
    const before: Partial<SongFields> = existing ? { ...existing } : {};
    if (existing) delete (before as Record<string, unknown>).tags;
    const patch = diffSong(before, next);
    patchSong(id, patch);
    router.back();
  };

  const confirmRemove = () => {
    const go = () => {
      removeSong(id);
      router.dismissAll();
    };
    if (Platform.OS === "web") {
      if (globalThis.confirm?.(`Remove “${existing?.title}” for the whole band?`)) go();
    } else
      Alert.alert("Remove this song?", `“${existing?.title}” goes for everyone in the band. Setlists keep the title.`, [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: go },
      ]);
  };

  const fillFromChart = () => {
    const m = chartMeta(f.chart);
    setF((x) => ({
      ...x,
      title: x.title || m.title || "",
      artist: x.artist || m.artist || "",
      key: x.key || m.key || "",
      tempo: x.tempo || (m.tempo ? String(m.tempo) : ""),
      capo: x.capo || (m.capo ? String(m.capo) : ""),
    }));
  };

  if (!canEdit) return <Text style={{ color: t.dim, padding: 24 }}>Guests can’t change songs.</Text>;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          title: existing ? "Edit song" : "New song",
          headerLeft: () => <Button title="Cancel" kind="ghost" onPress={() => router.back()} />,
          headerRight: () => <Button title="Save" kind="ghost" onPress={save} />,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 80, maxWidth: 900, width: "100%", alignSelf: "center" }}
      >
        <Field label="Title" value={f.title} onChangeText={set("title")} maxLength={120} autoFocus={!existing} />
        <Field label="Artist" value={f.artist} onChangeText={set("artist")} maxLength={120} />
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          <View style={{ flex: 1, minWidth: 120 }}>
            <Field
              label="Key"
              value={f.key}
              onChangeText={set("key")}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="G, F#m, Bb"
              maxLength={3}
            />
          </View>
          <View style={{ flex: 1, minWidth: 120 }}>
            <Field label="Tempo (bpm)" value={f.tempo} onChangeText={set("tempo")} keyboardType="number-pad" maxLength={3} />
          </View>
          <View style={{ flex: 1, minWidth: 100 }}>
            <Field label="Capo" value={f.capo} onChangeText={set("capo")} keyboardType="number-pad" maxLength={2} />
          </View>
          <View style={{ flex: 1, minWidth: 120 }}>
            <Field label="Length" value={f.duration} onChangeText={set("duration")} placeholder="3:45" maxLength={5} />
          </View>
        </View>
        <Field
          label="Arrangement"
          value={f.arrangement}
          onChangeText={set("arrangement")}
          multiline
          maxLength={4000}
          placeholder="Intro ×2 (keys) · V1 · Ch · Solo: guitar · Ch ×2"
          style={{ minHeight: 80 }}
        />
        <Field label="Notes" value={f.notes} onChangeText={set("notes")} multiline maxLength={2000} style={{ minHeight: 64 }} />
        <Field
          label="Chart (ChordPro)"
          value={f.chart}
          onChangeText={set("chart")}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          maxLength={65536}
          placeholder={"{c: Intro}\n[G]Chords go in [D]brackets before the [Em]word"}
          style={{ minHeight: 320, fontFamily: Platform.OS === "ios" ? MONO : "monospace", fontSize: 15 }}
        />
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {looksLikeChordsOverLyrics(f.chart) ? (
            <Button
              title="Convert chords-above-lyrics"
              icon="swap-vertical"
              onPress={() => setF((x) => ({ ...x, chart: chordsOverLyricsToChordPro(x.chart) }))}
            />
          ) : null}
          {/\{\s*(title|key|tempo|capo|artist)\s*:/i.test(f.chart) ? (
            <Button title="Fill details from chart" icon="sparkles-outline" onPress={fillFromChart} />
          ) : null}
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: 15 }}>
            {error}
          </Text>
        ) : null}
        <Button title="Save" kind="primary" icon="checkmark" onPress={save} />
        {existing ? <Button title="Remove song" kind="danger" icon="trash-outline" onPress={confirmRemove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
