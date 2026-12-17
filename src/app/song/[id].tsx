import { router, Stack, useLocalSearchParams } from "expo-router";
import { stepsBetween } from "../../music/chordpro";
import { useBand } from "../../state/store";
import { Empty, IconButton } from "../../ui/kit";
import { SongBody } from "../../ui/SongBody";

/** A song, opened from the song list or from a setlist row (then in that row's key, with its note). */
export default function SongScreen() {
  const { id, key, note } = useLocalSearchParams<{ id: string; key?: string; note?: string }>();
  const { view, canEdit } = useBand();
  const song = view?.songs[id];
  if (!song) return <Empty icon="musical-notes" title="This song is gone" body="Someone removed it from the band's songs." />;
  const steps = key && song.key ? (stepsBetween(song.key, key) ?? 0) : 0;
  return (
    <>
      <Stack.Screen
        options={{
          title: "",
          headerRight: canEdit
            ? () => (
                <IconButton
                  icon="create-outline"
                  label="Edit song"
                  onPress={() => router.push({ pathname: "/song/edit", params: { id } })}
                />
              )
            : undefined,
        }}
      />
      <SongBody song={song} setlistSteps={steps} playNote={note || undefined} />
    </>
  );
}
