import Constants from "expo-constants";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Platform, ScrollView, Switch, Text, View } from "react-native";
import { resetDemo, setSetting, signOut, syncNow, useApp } from "../../state/store";
import { Button, IconButton, SyncStatus } from "../../ui/kit";
import { MAX_FONT, MIN_FONT } from "../../ui/SongBody";
import { RADIUS, TOUCH, useTheme } from "../../ui/theme";

function Row({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH + 8, paddingVertical: 8 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontSize: 17, fontWeight: "600" }}>{title}</Text>
        {body ? <Text style={{ color: t.dim, fontSize: 14 }}>{body}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: t.dim, fontSize: 13, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", marginLeft: 4 }}>
        {title}
      </Text>
      <View style={{ backgroundColor: t.surface, borderRadius: RADIUS, paddingHorizontal: 16 }}>{children}</View>
    </View>
  );
}

export default function Settings() {
  const t = useTheme();
  const s = useApp((x) => x.settings);
  const session = useApp((x) => x.session);
  const toggle = (k: "capoShapes" | "edgeTaps" | "pedalScrollsFirst" | "showChords") => (
    <Switch
      accessibilityLabel={k}
      value={s[k]}
      onValueChange={(v) => setSetting(k, v)}
      trackColor={{ true: t.accent, false: t.surface2 }}
      thumbColor={Platform.OS === "android" ? t.text : undefined}
    />
  );
  return (
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 60, maxWidth: 700, width: "100%", alignSelf: "center" }}
    >
      <Section title="Look">
        <Row title="Stage mode" body="Black background, bright text, amber chords. Off: light, for daylight.">
          <Switch
            accessibilityLabel="Stage mode"
            value={s.theme === "stage"}
            onValueChange={(v) => setSetting("theme", v ? "stage" : "light")}
            trackColor={{ true: t.accent, false: t.surface2 }}
          />
        </Row>
        <Row title="Chart text size" body={`${s.fontSize} pt on this device`}>
          <View style={{ flexDirection: "row" }}>
            <IconButton
              icon="remove"
              label="Smaller text"
              disabled={s.fontSize <= MIN_FONT}
              onPress={() => setSetting("fontSize", Math.max(MIN_FONT, s.fontSize - 2))}
            />
            <IconButton
              icon="add"
              label="Bigger text"
              disabled={s.fontSize >= MAX_FONT}
              onPress={() => setSetting("fontSize", Math.min(MAX_FONT, s.fontSize + 2))}
            />
          </View>
        </Row>
        <Row title="Show chords" body="Off: lyrics only, for singers.">
          {toggle("showChords")}
        </Row>
        <Row title="Capo shapes" body="Show the chords a capo player fingers, not the sounding ones.">
          {toggle("capoShapes")}
        </Row>
      </Section>
      <Section title="Gig mode">
        <Row title="Tap the edges to turn" body="Tap the left or right side of a song to go back or on.">
          {toggle("edgeTaps")}
        </Row>
        <Row
          title="Page turner scrolls first"
          body="A Bluetooth pedal pages down through a long song, then goes to the next. Off: every press is the next song."
        >
          {toggle("pedalScrollsFirst")}
        </Row>
      </Section>
      <Section title={session?.kind === "linked" ? `Signed in as ${session.member.name}` : "Demo"}>
        <View style={{ paddingVertical: 12, gap: 12 }}>
          <SyncStatus />
          {session?.kind === "linked" ? (
            <>
              <Text style={{ color: t.dim, fontSize: 14 }}>
                Bands: {session.bands.map((b) => b.title + (b.role === "guest" ? " (guest)" : "")).join(", ") || "none yet"}
              </Text>
              <Text style={{ color: t.faint, fontSize: 13 }}>Missing a band? Send /songbook in that band’s Telegram group, then sync.</Text>
              <Button title="Sync now" icon="sync" onPress={() => void syncNow()} />
              <Button title="Unlink this device" kind="danger" icon="log-out-outline" onPress={() => void signOut()} />
            </>
          ) : (
            <>
              <Button
                title="Link with the band's Telegram"
                icon="paper-plane"
                kind="primary"
                onPress={() => void signOut().then(() => router.push("/link"))}
              />
              <Button title="Reset the demo band" icon="refresh" onPress={resetDemo} />
              <Button title="Leave the demo" kind="danger" icon="log-out-outline" onPress={() => void signOut()} />
            </>
          )}
        </View>
      </Section>
      <Text style={{ color: t.faint, fontSize: 13, textAlign: "center" }}>Gigbook {Constants.expoConfig?.version ?? ""}</Text>
    </ScrollView>
  );
}
