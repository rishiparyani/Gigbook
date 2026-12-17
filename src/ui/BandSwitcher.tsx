import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { selectBand, useApp } from "../state/store";
import { tap } from "./kit";
import { RADIUS, TOUCH, useTheme } from "./theme";

/** The band's name in the header; with more than one band, a tap picks another. */
export function BandSwitcher() {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const session = useApp((s) => s.session);
  const bandId = useApp((s) => s.bandId);
  const band = useApp((s) => (s.bandId ? s.bands[s.bandId]?.band : undefined));
  const bands = session?.kind === "linked" ? session.bands : [];
  const many = bands.length > 1;
  return (
    <>
      <Pressable
        accessibilityRole={many ? "button" : "header"}
        accessibilityLabel={many ? `${band?.title ?? "Band"}, switch band` : band?.title}
        disabled={!many}
        onPress={() => (tap(), setOpen(true))}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH }}
      >
        <Text style={{ color: t.text, fontSize: 18, fontWeight: "800" }} numberOfLines={1}>
          {band?.title ?? "Gigbook"}
        </Text>
        {band?.role === "guest" ? (
          <Text
            style={{
              color: t.warn,
              fontSize: 12,
              fontWeight: "800",
              borderWidth: 1,
              borderColor: t.warn,
              borderRadius: 6,
              paddingHorizontal: 5,
            }}
          >
            GUEST
          </Text>
        ) : null}
        {many ? <Ionicons name="chevron-down" size={16} color={t.dim} /> : null}
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityLabel="Close"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 24 }}
        >
          <View style={{ backgroundColor: t.surface, borderRadius: RADIUS, padding: 8, maxWidth: 420, width: "100%", alignSelf: "center" }}>
            {bands.map((b) => (
              <Pressable
                key={b.id}
                accessibilityRole="button"
                accessibilityState={{ selected: b.id === bandId }}
                onPress={() => {
                  selectBand(b.id);
                  setOpen(false);
                }}
                style={{ minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 10 }}
              >
                <Text style={{ color: t.text, fontSize: 18, fontWeight: b.id === bandId ? "800" : "500", flex: 1 }}>{b.title}</Text>
                {b.role === "guest" ? <Text style={{ color: t.warn, fontSize: 13 }}>guest</Text> : null}
                {b.id === bandId ? <Ionicons name="checkmark" size={20} color={t.accent} /> : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
