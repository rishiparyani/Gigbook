// Small building blocks with stage-sized touch targets.
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { dismissNotice, getState, patchSong, useApp } from "../state/store";
import { RADIUS, TOUCH, useTheme, type Theme } from "./theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export const tap = () => {
  if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => undefined);
};

export function Button({
  title,
  onPress,
  icon,
  kind = "plain",
  disabled,
  style,
  busy,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  kind?: "primary" | "plain" | "danger" | "ghost";
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const bg = kind === "primary" ? t.accent : kind === "ghost" ? "transparent" : t.surface2;
  const fg = kind === "primary" ? t.onAccent : kind === "danger" ? t.danger : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: TOUCH,
          paddingHorizontal: 16,
          borderRadius: RADIUS,
          backgroundColor: bg,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 16, fontWeight: "700" }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 24,
  disabled,
  active,
  style,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
  disabled?: boolean;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          width: TOUCH,
          height: TOUCH,
          borderRadius: RADIUS,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: active ? t.surface2 : "transparent",
          opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? (active ? t.accent : t.text)} />
    </Pressable>
  );
}

export function Pill({ children, color, bg }: { children: ReactNode; color?: string; bg?: string }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: bg ?? t.surface2 }}>
      <Text style={{ color: color ?? t.dim, fontSize: 13, fontWeight: "700" }}>{children}</Text>
    </View>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.dim, fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8 }}>{label}</Text>
      <TextInput
        placeholderTextColor={t.faint}
        accessibilityLabel={label}
        {...props}
        style={[
          {
            minHeight: TOUCH,
            borderRadius: RADIUS,
            backgroundColor: t.surface,
            color: t.text,
            paddingHorizontal: 14,
            paddingVertical: 10,
            fontSize: 17,
            borderWidth: 1,
            borderColor: t.border,
          },
          props.multiline && { textAlignVertical: "top" },
          props.style,
        ]}
      />
    </View>
  );
}

export function Empty({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 12 }}>
      <Ionicons name={icon} size={44} color={t.faint} />
      <Text style={{ color: t.text, fontSize: 20, fontWeight: "800", textAlign: "center" }}>{title}</Text>
      {body ? <Text style={{ color: t.dim, fontSize: 16, textAlign: "center", maxWidth: 420 }}>{body}</Text> : null}
      {children}
    </View>
  );
}

/** "Synced", "Offline · 2 changes waiting", "Syncing…" */
export function SyncStatus() {
  const t = useTheme();
  const session = useApp((s) => s.session);
  const syncing = useApp((s) => s.syncing);
  const error = useApp((s) => s.syncError);
  const online = useApp((s) => s.online);
  const waiting = useApp((s) => (s.bandId ? (s.bands[s.bandId]?.outbox.length ?? 0) : 0));
  if (!session) return null;
  let text: string;
  let color = t.dim;
  let icon: IconName = "checkmark-circle";
  if (session.kind === "demo") {
    text = "Demo band · on this device only";
    icon = "phone-portrait-outline";
  } else if (syncing) {
    text = "Syncing…";
    icon = "sync";
  } else if (!online || error) {
    text = `${online ? "Can't reach Gigspree" : "Offline"}${waiting ? ` · ${waiting} change${waiting > 1 ? "s" : ""} waiting` : " · showing saved copy"}`;
    color = t.warn;
    icon = "cloud-offline-outline";
  } else if (waiting) {
    text = `${waiting} change${waiting > 1 ? "s" : ""} waiting`;
    icon = "time-outline";
  } else {
    text = "Up to date";
    color = t.ok;
  }
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Ionicons name={icon} size={14} color={color} />
      <Text style={{ color, fontSize: 13, fontWeight: "600" }}>{text}</Text>
    </View>
  );
}

/** Messages from syncing: a change replaced someone else's, or a change was refused. */
export function Notices() {
  const t = useTheme();
  const notices = useApp((s) => s.notices);
  if (!notices.length) return null;
  return (
    <View style={{ gap: 8, padding: 12 }}>
      {notices.map((n) => (
        <View key={n.id} accessibilityRole="alert" style={[ns(t).box]}>
          <Text style={{ color: t.text, flex: 1, fontSize: 15 }}>
            {n.kind === "overwrote"
              ? `You replaced ${who(n.overwrote[0]?.by)}change to ${n.overwrote.map((o) => o.field).join(", ")} on “${n.title}”.`
              : n.kind === "dropped"
                ? `Couldn't save ${n.what}: ${n.message}`
                : n.band.role === "guest"
                  ? `You're a guest in ${n.band.title} now: you can read but not change.`
                  : `You can edit ${n.band.title} again.`}
          </Text>
          {n.kind === "overwrote" ? (
            <Button
              title="Undo"
              kind="ghost"
              onPress={() => {
                patchSong(n.songId, Object.fromEntries(n.overwrote.map((o) => [o.field, o.previous ?? null])) as never);
                dismissNotice(n.id);
              }}
            />
          ) : null}
          <IconButton icon="close" label="Dismiss" onPress={() => dismissNotice(n.id)} />
        </View>
      ))}
    </View>
  );
}

const who = (by?: string) => {
  const me = getState().session;
  if (!by || (me?.kind === "linked" && me.member.name === by)) return "an earlier ";
  return `${by}'s `;
};

const ns = (t: Theme) =>
  StyleSheet.create({
    box: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: t.surface2,
      borderRadius: RADIUS,
      paddingLeft: 14,
      borderLeftWidth: 4,
      borderLeftColor: t.warn,
    },
  });
