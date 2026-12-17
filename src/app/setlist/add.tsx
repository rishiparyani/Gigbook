// Adding band songs to a setlist: search, tap in the order to play them.
import { Ionicons } from "@expo/vector-icons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { isDivider } from "../../api/contract";
import { matchesSearch, sortSongs } from "../../model/songs";
import { editSetlist, useBand } from "../../state/store";
import { newRowId } from "../../util/ids";
import { Button, Empty, Field, tap } from "../../ui/kit";
import { RADIUS, useTheme } from "../../ui/theme";

export default function AddSongs() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { view } = useBand();
  const [q, setQ] = useState("");
  const setlist = view?.setlists[id];
  const songs = useMemo(() => sortSongs(Object.values(view?.songs ?? {})).filter((s) => matchesSearch(s, q)), [view?.songs, q]);
  if (!setlist) return <Empty icon="list" title="This setlist is gone" />;
  const onList = new Set(
    setlist.rows.flatMap((r) => (isDivider(r) ? [] : [r.song_id, ...(r.parts?.map((p) => p.song_id) ?? [])])).filter(Boolean),
  );
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerRight: () => <Button title="Done" kind="ghost" onPress={() => router.back()} /> }} />
      <View style={{ padding: 12 }}>
        <Field
          label="Find a song"
          value={q}
          onChangeText={setQ}
          placeholder="Title or artist"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>
      <FlatList
        data={songs}
        keyExtractor={(s) => s.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 60 }}
        ListEmptyComponent={<Empty icon="musical-notes" title="No songs match" body="Add songs to the band's list in the Songs tab." />}
        renderItem={({ item: s }) => {
          const added = onList.has(s.id);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Add ${s.title}${added ? ", already on the list" : ""}`}
              onPress={() => {
                tap();
                const last = view!.setlists[id]!.rows.at(-1)?.id ?? null;
                editSetlist(id, [
                  {
                    kind: "add",
                    row: {
                      id: newRowId(),
                      title: s.title,
                      ...(s.artist ? { sub: s.artist } : {}),
                      ...(s.key ? { tag: s.key } : {}),
                      song_id: s.id,
                    },
                    after: last,
                  },
                ]);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 14,
                marginVertical: 3,
                borderRadius: RADIUS,
                backgroundColor: t.surface,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontSize: 18, fontWeight: "700" }}>{s.title}</Text>
                {s.artist ? <Text style={{ color: t.dim, fontSize: 14 }}>{s.artist}</Text> : null}
              </View>
              {s.key ? <Text style={{ color: t.chord, fontWeight: "800", fontSize: 16 }}>{s.key}</Text> : null}
              <Ionicons name={added ? "checkmark-circle" : "add-circle-outline"} size={26} color={added ? t.ok : t.accent} />
            </Pressable>
          );
        }}
      />
    </View>
  );
}
