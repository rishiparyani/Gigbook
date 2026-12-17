import { router, useNavigation } from "expo-router";
import { useLayoutEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { matchesSearch, sortSongs } from "../../model/songs";
import { syncNow, useApp, useBand } from "../../state/store";
import { BandSwitcher } from "../../ui/BandSwitcher";
import { Empty, Field, IconButton, Notices, SyncStatus, tap } from "../../ui/kit";
import { useLayout } from "../../ui/layout";
import { SongBody } from "../../ui/SongBody";
import { RADIUS, useTheme } from "../../ui/theme";

export default function Songs() {
  const t = useTheme();
  const { view, canEdit } = useBand();
  const syncing = useApp((s) => s.syncing);
  const { split } = useLayout();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const nav = useNavigation();
  useLayoutEffect(
    () =>
      nav.setOptions({
        headerTitle: () => <BandSwitcher />,
        headerRight: () =>
          canEdit ? <IconButton icon="add" label="New song" onPress={() => router.push("/song/edit")} style={{ marginRight: 8 }} /> : null,
      }),
    [nav, canEdit],
  );
  const songs = useMemo(() => sortSongs(Object.values(view?.songs ?? {})).filter((s) => matchesSearch(s, q)), [view?.songs, q]);
  const current = split ? (picked && view?.songs[picked] ? picked : (songs[0]?.id ?? null)) : null;
  const count = Object.keys(view?.songs ?? {}).length;

  const list = (
    <FlatList
      data={songs}
      keyExtractor={(s) => s.id}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow()} tintColor={t.accent} />}
      ListHeaderComponent={
        <View style={{ padding: 12, gap: 10 }}>
          <SyncStatus />
          <Field
            label={`${count} song${count === 1 ? "" : "s"}`}
            value={q}
            onChangeText={setQ}
            placeholder="Find by title, artist or tag"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
          <Notices />
        </View>
      }
      ListEmptyComponent={
        count ? (
          <Empty icon="search" title="Nothing matches" />
        ) : (
          <Empty
            icon="musical-notes"
            title="No band songs yet"
            body={
              canEdit
                ? "Add the band's songs with their charts; everyone in the group gets them."
                : "When the band adds songs, they show up here."
            }
          />
        )
      }
      contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
      renderItem={({ item: s }) => {
        const selected = s.id === current;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${s.title}${s.artist ? ` by ${s.artist}` : ""}${s.key ? `, key ${s.key}` : ""}`}
            onPress={() => (tap(), split ? setPicked(s.id) : router.push({ pathname: "/song/[id]", params: { id: s.id } }))}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              marginHorizontal: 12,
              marginVertical: 3,
              padding: 14,
              borderRadius: RADIUS,
              backgroundColor: selected ? t.surface2 : t.surface,
              borderWidth: selected ? 1 : 0,
              borderColor: t.accent,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: t.text, fontSize: 18, fontWeight: "700" }} numberOfLines={1}>
                {s.title}
              </Text>
              <Text style={{ color: t.dim, fontSize: 14 }} numberOfLines={1}>
                {[s.artist, s.tempo_bpm ? `${s.tempo_bpm} bpm` : null, s.chart ? null : "no chart"].filter(Boolean).join(" · ")}
              </Text>
            </View>
            {view?.pendingSongs.has(s.id) ? <Text style={{ color: t.faint, fontSize: 12 }}>waiting</Text> : null}
            {s.key ? (
              <Text style={{ color: t.chord, fontSize: 18, fontWeight: "900", minWidth: 36, textAlign: "center" }}>{s.key}</Text>
            ) : null}
          </Pressable>
        );
      }}
    />
  );
  if (!split) return <View style={{ flex: 1, backgroundColor: t.bg }}>{list}</View>;
  const song = current ? view?.songs[current] : undefined;
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.bg }}>
      <View style={{ width: 360, borderRightWidth: 1, borderRightColor: t.border }}>{list}</View>
      <View style={{ flex: 1 }}>
        {song ? (
          <SongBody
            key={song.id}
            song={song}
            header={
              canEdit ? (
                <View style={{ alignItems: "flex-end" }}>
                  <IconButton
                    icon="create-outline"
                    label="Edit song"
                    onPress={() => router.push({ pathname: "/song/edit", params: { id: song.id } })}
                  />
                </View>
              ) : null
            }
          />
        ) : (
          <Empty icon="musical-notes" title="Pick a song" />
        )}
      </View>
    </View>
  );
}
