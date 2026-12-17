// Gig mode: the setlist played song by song, full screen. Swipe, tap an edge, or press a Bluetooth
// page turner. The setlist is held still while playing: if someone changes it mid-set, a banner
// offers the new order instead of moving songs under your fingers.
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useStageAwake } from "../../ui/useStageAwake";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, ScrollView, Text, View, type ListViewToken, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Song } from "../../api/contract";
import { gigPages, setlistSteps, type GigPage } from "../../model/setlist";
import { setSetting, useApp, useBand } from "../../state/store";
import { ChordChart } from "../../ui/ChordChart";
import { Empty, IconButton } from "../../ui/kit";
import { useLayout } from "../../ui/layout";
import { MAX_FONT, MIN_FONT, SongFacts, SongNotes, useAutoScroll, useKeyPlan } from "../../ui/SongBody";
import { useTheme } from "../../ui/theme";
import { usePedal, type PedalAction } from "../../ui/usePedal";

interface PageHandle {
  /** Scrolls a screenful; false when already at the end (or start). */
  scrollBy(dir: 1 | -1): boolean;
  toggleScroll(): void;
  scrolling(): boolean;
}

/** What gig mode is showing; it changes only when the player takes the update. */
const fingerprint = (pages: GigPage[]) =>
  JSON.stringify(
    pages.map((p) => (p.kind === "song" ? [p.key, p.title, p.playKey, p.note, p.song?.id, p.song?.version] : [p.key, p.title])),
  );

export default function GigMode() {
  useStageAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useLayout();
  const { view } = useBand();
  const settings = useApp((s) => s.settings);
  const setlist = view?.setlists[id];
  const live = useMemo(() => (setlist && view ? gigPages(setlist, view.songs) : []), [setlist, view]);
  const [pages, setPages] = useState(live);
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<GigPage>>(null);
  const handles = useRef(new Map<number, PageHandle>());
  // A list removed mid-gig keeps playing as it was (no banner offering an empty list).
  const changed = live.length > 0 && fingerprint(live) !== fingerprint(pages);

  const go = useCallback(
    (to: number) => {
      const i = Math.max(0, Math.min(pages.length - 1, to));
      if (i === index) return;
      if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      setIndex(i);
      listRef.current?.scrollToIndex({ index: i, animated: true });
    },
    [index, pages.length],
  );

  const onPedal = useCallback(
    (a: PedalAction) => {
      const h = handles.current.get(index);
      if (a === "next") return go(index + 1);
      if (a === "prev") return go(index - 1);
      if (!settings.pedalScrollsFirst) return go(index + (a === "down" ? 1 : -1));
      if (h?.scrollBy(a === "down" ? 1 : -1)) return;
      go(index + (a === "down" ? 1 : -1));
    },
    [go, index, settings.pedalScrollsFirst],
  );
  usePedal(onPedal);

  const takeUpdate = () => {
    const current = pages[index]?.key;
    const at = live.findIndex((p) => p.key === current);
    setPages(live);
    const i = at >= 0 ? at : Math.min(index, live.length - 1);
    setIndex(Math.max(0, i));
    requestAnimationFrame(() => listRef.current?.scrollToIndex({ index: Math.max(0, i), animated: false }));
  };

  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const v = viewableItems.find((x) => x.isViewable);
    if (v?.index != null) setIndex(v.index);
  }, []);

  if (!pages.length)
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <Empty icon="list" title="Nothing to play" body="This setlist has no songs." />
      </View>
    );

  const page = pages[index]!;
  const next = pages.slice(index + 1).find((p) => p.kind === "song") as Extract<GigPage, { kind: "song" }> | undefined;
  const songCount = pages.filter((p) => p.kind === "song" && !p.spare).length;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar hidden />
      {/* Top bar: where we are, and the few things a player touches mid-song. */}
      <View
        style={{
          paddingTop: Math.max(insets.top, 8),
          paddingHorizontal: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderBottomWidth: 1,
          borderBottomColor: t.border,
        }}
      >
        <IconButton icon="close" label="Leave gig mode" onPress={() => router.back()} />
        <Text
          style={{ color: t.dim, fontWeight: "800", fontSize: 15, minWidth: 54 }}
          accessibilityLabel={`Page ${index + 1} of ${pages.length}`}
        >
          {page.kind === "song" ? `${page.number}/${songCount}` : "Break"}
        </Text>
        <Text style={{ color: t.text, fontWeight: "800", fontSize: 17, flex: 1 }} numberOfLines={1}>
          {page.kind === "song" && page.medley
            ? `${page.medley.title} · ${page.medley.index + 1}/${page.medley.count}`
            : (setlist?.gig.title ?? "")}
        </Text>
        <IconButton
          icon="text"
          size={16}
          label="Smaller text"
          disabled={settings.fontSize <= MIN_FONT}
          onPress={() => setSetting("fontSize", Math.max(MIN_FONT, settings.fontSize - 2))}
        />
        <IconButton
          icon="text"
          size={26}
          label="Bigger text"
          disabled={settings.fontSize >= MAX_FONT}
          onPress={() => setSetting("fontSize", Math.min(MAX_FONT, settings.fontSize + 2))}
        />
        <ScrollToggle handle={() => handles.current.get(index)} />
      </View>

      {changed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="The setlist changed. Show the new order."
          onPress={takeUpdate}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            backgroundColor: t.surface2,
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderBottomWidth: 2,
            borderBottomColor: t.warn,
          }}
        >
          <Ionicons name="refresh" size={18} color={t.warn} />
          <Text style={{ color: t.text, fontSize: 15, flex: 1 }}>
            The setlist changed{setlist?.updated_by ? ` (${setlist.updated_by})` : ""}. Tap to update.
          </Text>
        </Pressable>
      ) : null}

      <FlatList
        key={width}
        ref={listRef}
        data={pages}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(p) => p.key}
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item, index: i }) => (
          <View style={{ width }}>
            {item.kind === "break" ? (
              <BreakPage title={item.title} next={pages.slice(i + 1).find((p) => p.kind === "song")?.title} />
            ) : (
              <SongPage
                ref={(h) => {
                  if (h) handles.current.set(i, h);
                  else handles.current.delete(i);
                }}
                page={item}
                edgeTaps={settings.edgeTaps}
                width={width}
                onEdge={(dir) => go(i + dir)}
              />
            )}
          </View>
        )}
      />

      {/* Footer: what's next, and big targets to move on. */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          borderTopWidth: 1,
          borderTopColor: t.border,
          paddingBottom: Math.max(insets.bottom, 6),
          paddingHorizontal: 4,
        }}
      >
        <IconButton icon="chevron-back" size={30} label="Previous song" disabled={index === 0} onPress={() => go(index - 1)} />
        <View style={{ flex: 1, alignItems: "center" }}>
          {next ? (
            <Text style={{ color: t.dim, fontSize: 15 }} numberOfLines={1}>
              Next: <Text style={{ color: t.text, fontWeight: "700" }}>{next.title}</Text>
              {next.playKey ? <Text style={{ color: t.chord, fontWeight: "800" }}>{`  ${next.playKey}`}</Text> : null}
            </Text>
          ) : (
            <Text style={{ color: t.faint, fontSize: 15 }}>Last song</Text>
          )}
        </View>
        <IconButton
          icon="chevron-forward"
          size={30}
          label="Next song"
          disabled={index === pages.length - 1}
          onPress={() => go(index + 1)}
        />
      </View>
    </View>
  );
}

function ScrollToggle({ handle }: { handle: () => PageHandle | undefined }) {
  const [, force] = useState(0);
  const playing = handle()?.scrolling() ?? false;
  return (
    <IconButton
      icon={playing ? "pause" : "play"}
      label={playing ? "Stop scrolling" : "Scroll by itself"}
      active={playing}
      onPress={() => {
        handle()?.toggleScroll();
        setTimeout(() => force((n) => n + 1), 0);
      }}
    />
  );
}

function BreakPage({ title, next }: { title: string; next?: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 }}>
      <Ionicons name="cafe-outline" size={56} color={t.faint} />
      <Text style={{ color: t.text, fontSize: 40, fontWeight: "900", textAlign: "center" }}>{title}</Text>
      {next ? <Text style={{ color: t.dim, fontSize: 20 }}>Then: {next}</Text> : null}
    </View>
  );
}

const SongPage = forwardRef<
  PageHandle,
  { page: Extract<GigPage, { kind: "song" }>; edgeTaps: boolean; width: number; onEdge: (dir: 1 | -1) => void }
>(function SongPage({ page, edgeTaps, width, onEdge }, ref) {
  const t = useTheme();
  const fontSize = useApp((s) => s.settings.fontSize);
  const showChords = useApp((s) => s.settings.showChords);
  const song: Song | undefined = page.song;
  const plan = useKeyPlan(song, setlistSteps(page));
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scroll = useAutoScroll(scrollRef, song?.duration_s);
  useImperativeHandle(
    ref,
    () => ({
      scrollBy(dir) {
        const { y, room, page: h } = scroll.position();
        if (dir === 1 ? y >= room - 4 : y <= 4) return false;
        const to = Math.max(0, Math.min(room, y + dir * h * 0.85));
        scrollRef.current?.scrollTo({ y: to, animated: true });
        return true;
      },
      toggleScroll: scroll.toggle,
      scrolling: () => scroll.playing,
    }),
    [scroll],
  );
  return (
    <ScrollView
      ref={scrollRef}
      onScroll={scroll.onScroll}
      scrollEventThrottle={32}
      onLayout={(e) => scroll.onLayout(e.nativeEvent.layout.height)}
      onContentSizeChange={(_, h) => scroll.onContentSize(h)}
      onTouchStart={scroll.playing ? scroll.stop : undefined}
      contentContainerStyle={{ paddingBottom: 200 }}
    >
      <Pressable
        accessible={false}
        disabled={!edgeTaps}
        onPress={(e) => {
          const x = e.nativeEvent.pageX;
          if (x < width * 0.18) onEdge(-1);
          else if (x > width * 0.82) onEdge(1);
        }}
        style={{ padding: 20, gap: 14, maxWidth: 1100, width: "100%", alignSelf: "center", cursor: "auto" } as object}
      >
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: Math.max(28, fontSize * 1.25), fontWeight: "900" }}>
            {page.title}
          </Text>
          {page.sub ? <Text style={{ color: t.dim, fontSize: 18 }}>{page.sub}</Text> : null}
        </View>
        {song ? (
          <SongFacts song={song} plan={plan} />
        ) : page.playKey ? (
          <Text style={{ color: t.chord, fontSize: 22, fontWeight: "900" }}>{page.playKey}</Text>
        ) : null}
        {page.note ? (
          <Text style={{ color: t.warn, fontSize: Math.max(18, fontSize * 0.85), fontWeight: "700" }} accessibilityRole="alert">
            {page.note}
          </Text>
        ) : null}
        <SongNotes song={song} fontSize={fontSize} steps={page.steps} />
        {song?.chart ? (
          <ChordChart chart={song.chart} steps={plan.steps} toKey={plan.chartKey} fontSize={fontSize} showChords={showChords} theme={t} />
        ) : (
          <Text style={{ color: t.faint, fontSize: 18 }}>
            {song ? "No chart for this song yet." : "Not in the band's songs: no chart."}
          </Text>
        )}
      </Pressable>
    </ScrollView>
  );
});
