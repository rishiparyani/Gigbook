import { Ionicons } from "@expo/vector-icons";
import { Redirect, router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { startDemo, useApp } from "../state/store";
import { Button } from "../ui/kit";
import { useTheme } from "../ui/theme";

export default function Welcome() {
  const t = useTheme();
  const session = useApp((s) => s.session);
  if (session) return <Redirect href="/" />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: 28,
          gap: 28,
          maxWidth: 520,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View
              style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="musical-notes" size={30} color={t.onAccent} />
            </View>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 40, fontWeight: "900", letterSpacing: -1 }}>
              Gigbook
            </Text>
          </View>
          <Text style={{ color: t.dim, fontSize: 18, lineHeight: 26 }}>
            The band’s songs and setlists on every phone and tablet. Charts in the right key, big and dark for the stage, and it works with
            no signal.
          </Text>
        </View>
        <View style={{ gap: 12 }}>
          <Button title="Link with the band's Telegram" icon="paper-plane" kind="primary" onPress={() => router.push("/link")} />
          <Text style={{ color: t.faint, fontSize: 14, lineHeight: 20 }}>
            Send /songbook to the Gigspree bot in your band’s group. It messages you a link that opens Gigbook.
          </Text>
        </View>
        <View style={{ gap: 12 }}>
          <Button title="Try the demo band" icon="play-circle-outline" onPress={() => startDemo()} />
          <Text style={{ color: t.faint, fontSize: 14 }}>Made-up songs and a gig, kept on this device only.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
