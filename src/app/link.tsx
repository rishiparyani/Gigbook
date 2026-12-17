// Linking this device: the bot's link opens gigbook://link?code=…, or the code is typed in.
import * as Device from "expo-device";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { ApiError, NetworkError } from "../api/client";
import { DEFAULT_API_URL, linkWithCode } from "../state/store";
import { Button, Field } from "../ui/kit";
import { useTheme } from "../ui/theme";

const deviceName = () =>
  Device.deviceName || Device.modelName || (Platform.OS === "web" ? "Web browser" : Platform.OS === "ios" ? "iPhone" : "Android");

export default function Link() {
  const t = useTheme();
  const params = useLocalSearchParams<{ code?: string; api?: string }>();
  const [code, setCode] = useState(params.code ?? "");
  const [apiUrl, setApiUrl] = useState(params.api ?? DEFAULT_API_URL);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  const go = async (c = code) => {
    if (!c.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await linkWithCode(c, apiUrl, deviceName());
      router.dismissAll();
      router.replace("/");
    } catch (e) {
      setError(
        e instanceof NetworkError
          ? "Couldn't reach Gigspree. Check the connection and try again."
          : e instanceof ApiError
            ? e.message
            : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  // Opened from the bot's link: link at once.
  useEffect(() => {
    if (params.code && !tried.current) {
      tried.current = true;
      void go(params.code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.code]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 24, gap: 20, maxWidth: 520, width: "100%", alignSelf: "center" }}
      >
        <Text style={{ color: t.text, fontSize: 17, lineHeight: 25 }}>
          In your band’s Telegram group, send <Text style={{ fontWeight: "800", color: t.accent }}>/songbook</Text>. The Gigspree bot
          messages you a link: open it on this device, or type the code from it here.
        </Text>
        <Field
          label="Code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="e.g. k3x9-pq72"
          onSubmitEditing={() => void go()}
          returnKeyType="go"
        />
        {advanced ? (
          <Field label="Server" value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: 15 }}>
            {error}
          </Text>
        ) : null}
        <Button title="Link" kind="primary" icon="link" busy={busy} disabled={!code.trim()} onPress={() => void go()} />
        <View style={{ alignItems: "flex-start" }}>
          <Button title={advanced ? "Hide server" : "Server…"} kind="ghost" onPress={() => setAdvanced((a) => !a)} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
