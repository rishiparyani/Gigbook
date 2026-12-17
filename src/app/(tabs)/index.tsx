import { Ionicons } from "@expo/vector-icons";
import { router, useNavigation } from "expo-router";
import { useLayoutEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { isDivider, type Setlist } from "../../api/contract";
import { fmtGigDate, fmtTotal, setDuration } from "../../model/setlist";
import { syncNow, useApp, useBand } from "../../state/store";
import { BandSwitcher } from "../../ui/BandSwitcher";
import { Empty, Notices, SyncStatus } from "../../ui/kit";
import { useLayout } from "../../ui/layout";
import { SetlistPanel } from "../../ui/SetlistPanel";
import { RADIUS, useTheme } from "../../ui/theme";

/** Next gig first, then later ones, then past ones (most recent first). */
function order(list: Setlist[]) {
  const now = Date.now() - 6 * 3600_000;
  const at = (s: Setlist) => (s.gig.starts_at ? new Date(s.gig.starts_at).getTime() : NaN);
  const coming = list.filter((s) => !(at(s) < now)).sort((a, b) => (at(a) || Infinity) - (at(b) || Infinity));
  const past = list.filter((s) => at(s) < now).sort((a, b) => at(b) - at(a));
  return { coming, past };
}

export default function Setlists() {
  const t = useTheme();
  const { view } = useBand();
  const syncing = useApp((s) => s.syncing);
  const { split } = useLayout();
  const [picked, setPicked] = useState<string | null>(null);
  const nav = useNavigation();
  useLayoutEffect(() => nav.setOptions({ headerTitle: () => <BandSwitcher /> }), [nav]);
  const { coming, past } = useMemo(() => order(Object.values(view?.setlists ?? {})), [view?.setlists]);
  const rows: ({ head: string } | Setlist)[] = [
    ...(coming.length ? [{ head: "Coming up" }, ...coming] : []),
    ...(past.length ? [{ head: "Earlier" }, ...past] : []),
  ];
  const current = split ? (picked && view?.setlists[picked] ? picked : (coming[0]?.id ?? past[0]?.id ?? null)) : null;

  const list = (
    <FlatList
      data={rows}
      keyExtractor={(r) => ("head" in r ? `h:${r.head}` : r.id)}
      refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow()} tintColor={t.accent} />}
      ListHeaderComponent={
        <View>
          <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
            <SyncStatus />
          </View>
          <Notices />
        </View>
      }
      ListEmptyComponent={
        <Empty
          icon="list"
          title="No setlists yet"
          body="Setlists are the numbered lists on your gigs' Telegram pages. Make one there (or ask the bot) and it shows up here."
        />
      }
      contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
      renderItem={({ item }) => {
        if ("head" in item)
          return (
            <Text
              style={{
                color: t.dim,
                fontSize: 13,
                fontWeight: "800",
                letterSpacing: 1,
                textTransform: "uppercase",
                paddingHorizontal: 16,
                paddingTop: 16,
                paddingBottom: 6,
              }}
            >
              {item.head}
            </Text>
          );
        const songsCount = item.rows.filter((r) => !isDivider(r) && !r.spare).length;
        const d = setDuration(item, view?.songs ?? {});
        const selected = item.id === current;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.gig.title}, ${item.heading}, ${songsCount} songs`}
            onPress={() => (split ? setPicked(item.id) : router.push({ pathname: "/setlist/[id]", params: { id: item.id } }))}
            style={({ pressed }) => ({
              marginHorizontal: 12,
              marginVertical: 4,
              padding: 16,
              borderRadius: RADIUS,
              backgroundColor: selected ? t.surface2 : t.surface,
              borderWidth: selected ? 1 : 0,
              borderColor: t.accent,
              opacity: pressed ? 0.75 : 1,
              gap: 4,
            })}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: t.text, fontSize: 19, fontWeight: "800", flex: 1 }} numberOfLines={1}>
                {item.gig.title}
              </Text>
              {view?.pendingSetlists.has(item.id) ? (
                <Ionicons name="time-outline" size={16} color={t.dim} accessibilityLabel="Changes waiting to sync" />
              ) : null}
              <Ionicons name="chevron-forward" size={18} color={t.faint} />
            </View>
            <Text style={{ color: t.dim, fontSize: 15 }} numberOfLines={1}>
              {[fmtGigDate(item.gig.starts_at), item.gig.place].filter(Boolean).join(" · ")}
            </Text>
            <Text style={{ color: t.faint, fontSize: 14 }}>
              {item.heading} · {songsCount} song{songsCount === 1 ? "" : "s"}
              {d.total ? ` · ${fmtTotal(d.total)}${d.unknown ? "+" : ""}` : ""}
            </Text>
          </Pressable>
        );
      }}
    />
  );

  if (!split) return <View style={{ flex: 1, backgroundColor: t.bg }}>{list}</View>;
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.bg }}>
      <View style={{ width: 380, borderRightWidth: 1, borderRightColor: t.border }}>{list}</View>
      <View style={{ flex: 1 }}>{current ? <SetlistPanel id={current} /> : <Empty icon="list" title="Pick a setlist" />}</View>
    </View>
  );
}
