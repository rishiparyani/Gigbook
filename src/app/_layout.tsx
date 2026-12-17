import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as Network from "expo-network";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, AppState, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { init, setOnline, syncNow, useApp } from "../state/store";
import { useTheme } from "../ui/theme";

/** Keeps the band fresh: on start, coming back to the app, the network returning, and every 60 s. */
function useSyncTriggers() {
  const ready = useApp((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    const subs = [
      AppState.addEventListener("change", (st) => st === "active" && void syncNow()),
      Network.addNetworkStateListener((n) => setOnline(n.isConnected !== false && n.isInternetReachable !== false)),
    ];
    void Network.getNetworkStateAsync()
      .then((n) => setOnline(n.isConnected !== false && n.isInternetReachable !== false))
      .catch(() => undefined);
    const timer = setInterval(() => AppState.currentState === "active" && void syncNow(), 60_000);
    return () => {
      subs.forEach((s) => s.remove());
      clearInterval(timer);
    };
  }, [ready]);
}

export default function RootLayout() {
  const ready = useApp((s) => s.ready);
  const t = useTheme();
  useEffect(() => void init(), []);
  useSyncTriggers();
  const navTheme = {
    ...(t.dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(t.dark ? DarkTheme : DefaultTheme).colors,
      background: t.bg,
      card: t.bg,
      text: t.text,
      border: t.border,
      primary: t.accent,
    },
  };
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaProvider>
        <ThemeProvider value={navTheme}>
          <StatusBar style={t.dark ? "light" : "dark"} />
          {!ready ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.bg }}>
              <ActivityIndicator color={t.accent} />
            </View>
          ) : (
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: t.bg },
                headerTintColor: t.text,
                headerTitleStyle: { fontWeight: "800" },
                contentStyle: { backgroundColor: t.bg },
                headerShadowVisible: false,
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Gigbook" }} />
              <Stack.Screen name="welcome" options={{ headerShown: false }} />
              <Stack.Screen name="link" options={{ title: "Link this device", presentation: "modal" }} />
              <Stack.Screen name="songbook/link" options={{ headerShown: false }} />
              <Stack.Screen name="song/[id]" options={{ title: "" }} />
              <Stack.Screen name="song/edit" options={{ title: "Edit song", presentation: "modal" }} />
              <Stack.Screen name="setlist/[id]" options={{ title: "" }} />
              <Stack.Screen name="setlist/add" options={{ title: "Add songs", presentation: "modal" }} />
              <Stack.Screen name="gig/[id]" options={{ headerShown: false, presentation: "fullScreenModal", animation: "fade" }} />
            </Stack>
          )}
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
