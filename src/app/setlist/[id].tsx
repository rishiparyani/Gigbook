import { Stack, useLocalSearchParams } from "expo-router";
import { useBand } from "../../state/store";
import { SetlistPanel } from "../../ui/SetlistPanel";

export default function SetlistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { view } = useBand();
  return (
    <>
      <Stack.Screen options={{ title: view?.setlists[id]?.heading ?? "Setlist" }} />
      <SetlistPanel id={id} />
    </>
  );
}
