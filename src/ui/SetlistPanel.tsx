// One setlist: the running order, ready to play, and (for members) to rearrange.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, Text, View } from "react-native";
import { isDivider, type ListRow, type SongRow } from "../api/contract";
import { fmtDuration, fmtGigDate, fmtTotal, rowSummary, setDuration, songIndex } from "../model/setlist";
import { moveTo } from "../sync/listEdits";
import { editSetlist, useBand } from "../state/store";
import { newRowId } from "../util/ids";
import { useLayout } from "./layout";
import { Button, Empty, Field, IconButton, Pill, tap } from "./kit";
import { RADIUS, TOUCH, useTheme } from "./theme";

export function SetlistPanel({ id }: { id: string }) {
  const t = useTheme();
  const { view, canEdit } = useBand();
  const setlist = view?.setlists[id];
  const [editing, setEditing] = useState(false);
  const narrow = useLayout().width < 600;
  const [rowForm, setRowForm] = useState<ListRow | null>(null);
  const find = useMemo(() => songIndex(view?.songs ?? {}), [view?.songs]);
  if (!setlist || !view) return <Empty icon="list" title="This setlist is gone" body="It was removed from the gig's page." />;
  const rows = setlist.rows;
  const d = setDuration(setlist, view.songs);
  let n = 0;
  const numbers = rows.map((r) => (isDivider(r) ? 0 : ++n));

  const openRow = (r: SongRow, part?: number) => {
    const ref = part === undefined ? r : r.parts![part]!;
    const song = find(ref);
    if (!song) return;
    const key = part === undefined ? r.tag : ref.tag;
    router.push({ pathname: "/song/[id]", params: { id: song.id, key: key ?? "", note: ref.note ?? "" } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 12, paddingBottom: 120, maxWidth: 900, width: "100%", alignSelf: "center" }}
        ListHeaderComponent={
          <View style={{ gap: 6, paddingHorizontal: 4, paddingBottom: 12 }}>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 28, fontWeight: "900" }}>
              {setlist.gig.title}
            </Text>
            <Text style={{ color: t.dim, fontSize: 16 }}>
              {[fmtGigDate(setlist.gig.starts_at), setlist.gig.place].filter(Boolean).join(" · ")}
            </Text>
            <Text style={{ color: t.faint, fontSize: 14 }}>
              {setlist.heading}
              {d.total ? ` · ${fmtTotal(d.total)}${d.unknown ? ` + ${d.unknown} untimed` : ""}` : ""}
              {setlist.updated_by ? ` · changed by ${setlist.updated_by}` : ""}
              {view.pendingSetlists.has(id) ? " · changes waiting to sync" : ""}
            </Text>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
              <Button
                title="Play"
                icon="play"
                kind="primary"
                style={{ flexGrow: 1, minWidth: 160 }}
                disabled={!rows.some((r) => !isDivider(r))}
                onPress={() => router.push({ pathname: "/gig/[id]", params: { id } })}
              />
              {canEdit ? (
                <Button
                  title={editing ? "Done" : "Edit"}
                  icon={editing ? "checkmark" : "create-outline"}
                  onPress={() => setEditing((e) => !e)}
                  style={{ minWidth: 120 }}
                />
              ) : null}
            </View>
            {!canEdit ? (
              <Text style={{ color: t.warn, fontSize: 14, marginTop: 6 }}>
                You’re a guest in this group: you can read and play, not change.
              </Text>
            ) : null}
          </View>
        }
        ListFooterComponent={
          editing ? (
            <View style={{ flexDirection: "row", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
              <Button
                title="Add songs"
                icon="add"
                onPress={() => router.push({ pathname: "/setlist/add", params: { id } })}
                style={{ flexGrow: 1 }}
              />
              <Button
                title="Add a break"
                icon="pause-outline"
                onPress={() =>
                  editSetlist(id, [{ kind: "add", row: { id: newRowId(), divider: "Break" }, after: rows.at(-1)?.id ?? null }])
                }
                style={{ flexGrow: 1 }}
              />
            </View>
          ) : undefined
        }
        renderItem={({ item: r, index }) => {
          const up = () => editSetlist(id, [moveTo(rows, r.id, index - 1)]);
          const down = () => editSetlist(id, [moveTo(rows, r.id, index + 1)]);
          const tools = editing ? (
            <View style={{ flexDirection: "row", alignSelf: editing && narrow && !isDivider(r) ? "flex-end" : "auto" }}>
              <IconButton icon="arrow-up" label={`Move ${isDivider(r) ? "break" : r.title} up`} disabled={index === 0} onPress={up} />
              <IconButton
                icon="arrow-down"
                label={`Move ${isDivider(r) ? "break" : r.title} down`}
                disabled={index === rows.length - 1}
                onPress={down}
              />
              <IconButton icon="ellipsis-horizontal" label={`Change ${isDivider(r) ? "break" : r.title}`} onPress={() => setRowForm(r)} />
            </View>
          ) : null;
          if (isDivider(r))
            return (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 4 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
                <Text style={{ color: t.dim, fontWeight: "800", fontSize: 14, letterSpacing: 0.6 }}>{r.divider}</Text>
                <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
                {tools}
              </View>
            );
          const sum = rowSummary(r, view.songs);
          return (
            <View
              style={{
                flexDirection: editing && narrow ? "column" : "row",
                alignItems: editing && narrow ? "stretch" : "center",
                marginVertical: 3,
                borderRadius: RADIUS,
                backgroundColor: t.surface,
                paddingRight: editing ? 4 : 0,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${numbers[index]}. ${r.title}${r.tag ? `, key ${r.tag}` : ""}`}
                disabled={editing || !!r.parts?.length || !sum?.linked}
                onPress={() => (tap(), openRow(r))}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  gap: 12,
                  padding: 14,
                  opacity: pressed ? 0.75 : r.spare ? 0.7 : 1,
                  alignItems: "center",
                })}
              >
                <Text style={{ color: t.faint, fontSize: 18, fontWeight: "800", width: 28, textAlign: "right" }}>{numbers[index]}</Text>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Text style={{ color: t.text, fontSize: 19, fontWeight: "700", flexShrink: 1 }}>{r.title}</Text>
                    {r.spare ? <Pill>spare</Pill> : null}
                    {!r.parts?.length && !sum?.linked ? <Pill color={t.faint}>no chart</Pill> : null}
                  </View>
                  {r.sub ? <Text style={{ color: t.dim, fontSize: 15 }}>{r.sub}</Text> : null}
                  {r.parts?.length ? (
                    <View style={{ gap: 2, marginTop: 4 }}>
                      {r.parts.map((p, i) => {
                        const linked = !!find(p);
                        return (
                          <Pressable
                            key={i}
                            accessibilityRole="button"
                            disabled={editing || !linked}
                            onPress={() => (tap(), openRow(r, i))}
                            style={{ flexDirection: "row", gap: 8, alignItems: "center", minHeight: 36 }}
                          >
                            <Ionicons name="return-down-forward" size={16} color={t.faint} />
                            <View style={{ flex: 1 }}>
                              <Text style={{ color: linked ? t.text : t.dim, fontSize: 16 }}>{p.title}</Text>
                              {p.steps?.length ? (
                                <Text style={{ color: t.section, fontSize: 13 }} numberOfLines={2}>
                                  {p.steps.map((st) => st.name).join(" · ")}
                                </Text>
                              ) : null}
                            </View>
                            {p.tag ? <Text style={{ color: t.chord, fontWeight: "800", fontSize: 15 }}>{p.tag}</Text> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                  {r.people?.length ? (
                    <Text style={{ color: t.dim, fontSize: 14 }}>{r.people.map((p) => `${p.role}: ${p.name}`).join(" · ")}</Text>
                  ) : null}
                  {r.note ? <Text style={{ color: t.warn, fontSize: 14 }}>{r.note}</Text> : null}
                  {r.steps?.length ? (
                    <Text style={{ color: t.section, fontSize: 14 }} numberOfLines={2}>
                      {r.steps.map((st) => st.name).join(" · ")}
                    </Text>
                  ) : null}
                </View>
                {r.tag ? (
                  <Text style={{ color: t.chord, fontSize: 20, fontWeight: "900", minWidth: 36, textAlign: "center" }}>{r.tag}</Text>
                ) : null}
                {sum?.duration && !editing ? <Text style={{ color: t.faint, fontSize: 13 }}>{fmtDuration(sum.duration)}</Text> : null}
              </Pressable>
              {tools}
            </View>
          );
        }}
      />
      <RowForm setlistId={id} row={rowForm} onClose={() => setRowForm(null)} />
    </View>
  );
}

/** Change a row's key and note, rename a break, or take a row off. */
function RowForm({ setlistId, row, onClose }: { setlistId: string; row: ListRow | null; onClose: () => void }) {
  const t = useTheme();
  const [tag, setTag] = useState("");
  const [note, setNote] = useState("");
  const [label, setLabel] = useState("");
  const [lastId, setLastId] = useState<string | null>(null);
  if (row && row.id !== lastId) {
    setLastId(row.id);
    setTag(isDivider(row) ? "" : (row.tag ?? ""));
    setNote(isDivider(row) ? "" : (row.note ?? ""));
    setLabel(isDivider(row) ? row.divider : row.title);
  }
  if (!row) return null;
  const save = () => {
    let next: ListRow;
    if (isDivider(row)) next = { ...row, divider: label.trim() || "Break" };
    else {
      const { tag: _t, note: _n, ...rest } = row;
      next = {
        ...rest,
        title: label.trim() || row.title,
        ...(tag.trim() ? { tag: tag.trim().slice(0, 12) } : {}),
        ...(note.trim() ? { note: note.trim().slice(0, 200) } : {}),
      };
    }
    editSetlist(setlistId, [{ kind: "set", row: next }]);
    onClose();
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close"
        style={{ flex: 1, backgroundColor: "#000a", justifyContent: "center", padding: 20 }}
      >
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: t.surface,
            borderRadius: RADIUS,
            padding: 20,
            gap: 16,
            maxWidth: 480,
            width: "100%",
            alignSelf: "center",
          }}
        >
          <Field label={isDivider(row) ? "Break" : "Title"} value={label} onChangeText={setLabel} maxLength={120} />
          {!isDivider(row) ? (
            <>
              <Field
                label="Key tonight"
                value={tag}
                onChangeText={setTag}
                autoCapitalize="characters"
                maxLength={12}
                placeholder="e.g. G or F#m"
              />
              <Field label="Note" value={note} onChangeText={setNote} maxLength={200} placeholder="e.g. Count in 4, no intro" />
            </>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Button title="Save" kind="primary" onPress={save} style={{ flexGrow: 1 }} />
            <Button
              title="Take off the list"
              kind="danger"
              icon="trash-outline"
              onPress={() => {
                editSetlist(setlistId, [{ kind: "remove", id: row.id }]);
                onClose();
              }}
              style={{ flexGrow: 1 }}
            />
          </View>
          <View style={{ minHeight: TOUCH - 20 }}>
            <Text style={{ color: t.faint, fontSize: 13 }}>Changes show on the gig’s Telegram page too.</Text>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
