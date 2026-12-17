// The app's state: who is signed in, the bands kept on this device, settings, and syncing.
// A small store (no library): `useApp(selector)` re-renders only when the selected value changes.
import { useSyncExternalStore } from "react";
import { HttpApi, type Api } from "../api/client";
import type { Band, ListEdit, Member, SongPatch } from "../api/contract";
import { DEMO_BAND, DEMO_SETLISTS, DEMO_SONGS } from "../demo/seed";
import { deleteBand, loadBand, saveBand } from "../storage/bandStore";
import { kv } from "../storage/kv";
import { getToken, setToken } from "../storage/secret";
import {
  AuthLostError,
  emptyBand,
  queueSetlistEdits,
  queueSongPatch,
  queueSongRemove,
  sync,
  viewOf,
  type BandData,
  type BandView,
  type Notice,
} from "../sync/engine";

export type ThemeName = "stage" | "light";

export interface Settings {
  theme: ThemeName;
  /** Base size of chart text, in points. */
  fontSize: number;
  /** Show chords as a capo player's shapes. */
  capoShapes: boolean;
  /** Tap the left/right edge of a song in gig mode to go back/forward. */
  edgeTaps: boolean;
  /** Page-turner keys scroll within a song first, then go to the next song. */
  pedalScrollsFirst: boolean;
  /** Show chords (off: lyrics only, for singers). */
  showChords: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "stage",
  fontSize: 22,
  capoShapes: false,
  edgeTaps: true,
  pedalScrollsFirst: true,
  showChords: true,
};

export type Session = { kind: "demo" } | { kind: "linked"; apiUrl: string; member: Member; bands: Band[] };

export interface AppState {
  ready: boolean;
  session: Session | null;
  settings: Settings;
  bandId: string | null;
  bands: Record<string, BandData>;
  syncing: boolean;
  online: boolean;
  syncError: string | null;
  notices: (Notice & { id: number })[];
  /** Extra transpose per song, on this device only (semitones). */
  transpose: Record<string, number>;
}

let state: AppState = {
  ready: false,
  session: null,
  settings: DEFAULT_SETTINGS,
  bandId: null,
  bands: {},
  syncing: false,
  online: true,
  syncError: null,
  notices: [],
  transpose: {},
};

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const getState = () => state;

function set(next: Partial<AppState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(state),
    () => select(state),
  );
}

// --- Saving -----------------------------------------------------------------------------------

const saved = new Map<string, BandData>();

function setBand(id: string, fn: (d: BandData) => BandData) {
  const cur = state.bands[id];
  if (!cur) return;
  const next = fn(cur);
  if (next === cur) return;
  set({ bands: { ...state.bands, [id]: next } });
  saveBand(saved.get(id) ?? null, next);
  saved.set(id, next);
}

const APP_KEYS = { session: "app:session", settings: "app:settings", band: "app:band", transpose: "app:transpose" };
const saveApp = (key: string, v: unknown) => kv.write([[key, v === null ? null : JSON.stringify(v)]]);
const readApp = <T>(key: string): T | null => {
  try {
    const v = kv.get(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};

// --- The band on screen -----------------------------------------------------------------------

const views = new WeakMap<BandData, BandView>();
export function bandView(d: BandData): BandView {
  let v = views.get(d);
  if (!v) views.set(d, (v = viewOf(d)));
  return v;
}

export function useBand(): { data: BandData | null; view: BandView | null; canEdit: boolean } {
  const data = useApp((s) => (s.bandId ? (s.bands[s.bandId] ?? null) : null));
  return { data, view: data ? bandView(data) : null, canEdit: !!data && data.band.role === "member" };
}

// --- Starting -------------------------------------------------------------------------------

export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || "https://gigspree.in";

let token: string | null = null;
let api: Api | null = null;

export async function init() {
  if (state.ready) return;
  const session = readApp<Session>(APP_KEYS.session);
  const settings = { ...DEFAULT_SETTINGS, ...(readApp<Partial<Settings>>(APP_KEYS.settings) ?? {}) };
  const transpose = readApp<Record<string, number>>(APP_KEYS.transpose) ?? {};
  token = session?.kind === "linked" ? await getToken() : null;
  if (session?.kind === "linked" && token) api = new HttpApi(session.apiUrl, token);
  const bandIds = session?.kind === "demo" ? [DEMO_BAND.id] : session?.kind === "linked" ? session.bands.map((b) => b.id) : [];
  const bands: Record<string, BandData> = {};
  for (const id of bandIds) {
    const d = loadBand(id);
    if (d) {
      bands[id] = d;
      saved.set(id, d);
    }
  }
  let bandId = readApp<string>(APP_KEYS.band);
  if (!bandId || !bands[bandId]) bandId = bandIds.find((id) => bands[id]) ?? bandIds[0] ?? null;
  const usable = session?.kind === "demo" || (session?.kind === "linked" && !!token);
  set({ ready: true, session: usable ? session : null, settings, transpose, bands, bandId });
  if (usable) void syncNow();
}

export function startDemo() {
  const d: BandData = {
    ...emptyBand(DEMO_BAND, true),
    songs: Object.fromEntries(DEMO_SONGS.map((s) => [s.id, s])),
    setlists: Object.fromEntries(DEMO_SETLISTS.map((s) => [s.id, s])),
  };
  const existing = loadBand(DEMO_BAND.id);
  const data = existing ?? d;
  if (!existing) saveBand(null, data);
  saved.set(DEMO_BAND.id, data);
  saveApp(APP_KEYS.session, { kind: "demo" });
  saveApp(APP_KEYS.band, DEMO_BAND.id);
  set({ session: { kind: "demo" }, bands: { [DEMO_BAND.id]: data }, bandId: DEMO_BAND.id });
}

/** Resets the demo band to its starting songs and setlists. */
export function resetDemo() {
  deleteBand(DEMO_BAND.id);
  saved.delete(DEMO_BAND.id);
  startDemo();
}

export async function linkWithCode(code: string, apiUrl: string, deviceName: string) {
  const r = await new HttpApi(apiUrl, null).link(code.trim(), deviceName);
  token = r.token;
  await setToken(r.token);
  api = new HttpApi(apiUrl, r.token);
  const session: Session = { kind: "linked", apiUrl, member: r.member, bands: r.bands };
  saveApp(APP_KEYS.session, session);
  const bands: Record<string, BandData> = {};
  for (const b of r.bands) {
    const d = loadBand(b.id) ?? emptyBand(b);
    bands[b.id] = { ...d, band: b };
    saveBand(saved.get(b.id) ?? null, bands[b.id]!);
    saved.set(b.id, bands[b.id]!);
  }
  const bandId = r.bands[0]?.id ?? null;
  saveApp(APP_KEYS.band, bandId);
  set({ session, bands, bandId, syncError: null });
  await syncNow();
}

export async function signOut({ forget = true } = {}) {
  const s = state.session;
  if (s?.kind === "linked" && api) await api.revoke().catch(() => undefined);
  await setToken(null);
  token = null;
  api = null;
  if (forget) for (const id of Object.keys(state.bands)) deleteBand(id);
  saved.clear();
  saveApp(APP_KEYS.session, null);
  saveApp(APP_KEYS.band, null);
  set({ session: null, bands: {}, bandId: null, notices: [], syncError: null });
}

export function selectBand(id: string) {
  if (!state.bands[id]) return;
  saveApp(APP_KEYS.band, id);
  set({ bandId: id });
  void syncNow();
}

// --- Changing things --------------------------------------------------------------------------

let syncSoon: ReturnType<typeof setTimeout> | null = null;
function afterEdit() {
  if (syncSoon) clearTimeout(syncSoon);
  syncSoon = setTimeout(() => void syncNow(), 400);
}

export function editSetlist(setlistId: string, edits: ListEdit[]) {
  if (!state.bandId) return;
  setBand(state.bandId, (d) => queueSetlistEdits(d, setlistId, edits));
  afterEdit();
}

export function patchSong(songId: string, fields: SongPatch["fields"]) {
  if (!state.bandId || !Object.keys(fields).length) return;
  setBand(state.bandId, (d) => queueSongPatch(d, songId, fields));
  afterEdit();
}

export function removeSong(songId: string) {
  if (!state.bandId) return;
  setBand(state.bandId, (d) => queueSongRemove(d, songId));
  afterEdit();
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  const settings = { ...state.settings, [key]: value };
  saveApp(APP_KEYS.settings, settings);
  set({ settings });
}

export function setTranspose(songId: string, steps: number) {
  const s = ((steps % 12) + 12) % 12;
  const norm = s > 6 ? s - 12 : s;
  const transpose = { ...state.transpose };
  if (norm) transpose[songId] = norm;
  else delete transpose[songId];
  saveApp(APP_KEYS.transpose, transpose);
  set({ transpose });
}

let noticeId = 0;
export function dismissNotice(id: number) {
  set({ notices: state.notices.filter((n) => n.id !== id) });
}

export function setOnline(online: boolean) {
  if (online === state.online) return;
  set({ online });
  if (online) void syncNow();
}

// --- Syncing ----------------------------------------------------------------------------------

let running: Promise<void> | null = null;
let again = false;

// Browser tests (npm run e2e) wait for a whole sync instead of sleeping a fixed time. Only in a web
// build made with EXPO_PUBLIC_E2E=1; the value is fixed at build time, so other builds drop this.
if (process.env.EXPO_PUBLIC_E2E === "1" && typeof window !== "undefined") {
  (window as unknown as { __gigbookSync: () => Promise<void> }).__gigbookSync = () => {
    if (syncSoon) clearTimeout(syncSoon);
    syncSoon = null;
    return syncNow();
  };
}

/** Syncs the band on screen (single flight: a call while one runs makes it run once more after). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await syncOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce() {
  const session = state.session;
  const id = state.bandId;
  if (!id || !session || session.kind === "demo" || !api) return;
  set({ syncing: true });
  try {
    // Refresh which bands this member is in (and their role) now and then.
    const me = await api.me().catch(() => null);
    if (me && state.session?.kind === "linked") {
      const s: Session = { ...state.session, member: me.member, bands: me.bands };
      saveApp(APP_KEYS.session, s);
      const bands: Record<string, BandData> = {};
      for (const b of me.bands) {
        bands[b.id] = state.bands[b.id] ?? emptyBand(b);
        if (!state.bands[b.id]) {
          saveBand(null, bands[b.id]!);
          saved.set(b.id, bands[b.id]!);
        }
      }
      // Bands this member is no longer in: forget them, and their copy on this device.
      for (const old of Object.keys(state.bands))
        if (!bands[old]) {
          deleteBand(old);
          saved.delete(old);
        }
      const bandId = bands[state.bandId ?? ""] ? state.bandId : (me.bands[0]?.id ?? null);
      if (bandId !== state.bandId) saveApp(APP_KEYS.band, bandId);
      set({ session: s, bands, bandId });
      if (bandId !== id) {
        set({ syncing: false });
        if (bandId) again = true;
        return;
      }
    }
    if (!state.bands[id]) return set({ syncing: false });
    // Reads fall back to the copy at the start, should the band go (signed out) mid-sync.
    const start = state.bands[id]!;
    const r = await sync(api, { get: () => state.bands[id] ?? start, update: (fn) => setBand(id, fn) });
    const notices = r.notices.map((n) => ({ ...n, id: ++noticeId }));
    set({
      syncing: false,
      syncError: r.complete ? null : (r.error ?? "Couldn't reach Gigspree"),
      notices: notices.length ? [...state.notices, ...notices].slice(-5) : state.notices,
    });
  } catch (e) {
    if (e instanceof AuthLostError) {
      set({ syncing: false, syncError: e.message });
      await signOut({ forget: false });
      return;
    }
    set({ syncing: false, syncError: e instanceof Error ? e.message : String(e) });
  }
}
