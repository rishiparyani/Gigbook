import { beforeEach, describe, expect, it } from "vitest";
import { isDivider, type SongRow } from "../src/api/contract";
import { seededServer } from "../mock/server";
import type { MemoryServer } from "../mock/memoryServer";
import {
  AuthLostError,
  emptyBand,
  queueSetlistEdits,
  queueSongPatch,
  queueSongRemove,
  sync,
  viewOf,
  type BandData,
  type SyncIO,
} from "../src/sync/engine";
import { moveTo } from "../src/sync/listEdits";
import { MemoryApi } from "./memoryApi";

const SET = "gig-blue-door:set";

/** A phone: its own copy of the band and its own connection. */
class Device {
  data: BandData;
  io: SyncIO = { get: () => this.data, update: (fn) => void (this.data = fn(this.data)) };
  constructor(
    readonly api: MemoryApi,
    band = { id: "g-demo", title: "The Demo Band", role: "member" as const },
  ) {
    this.data = emptyBand(band);
  }
  sync() {
    return sync(this.api, this.io);
  }
  edit(fn: (d: BandData) => BandData) {
    this.data = fn(this.data);
  }
  get view() {
    return viewOf(this.data);
  }
  titles(set = SET) {
    return this.view.setlists[set]!.rows.map((r) => (isDivider(r) ? `|${r.divider}` : r.title));
  }
}

async function linked(server: MemoryServer, member: string) {
  const code = `code-${member}-${Math.random()}`;
  server.issueCode(member, code);
  const api = new MemoryApi(server);
  api.token = (await api.link(code, "test phone")).token;
  return new Device(api);
}

let server: MemoryServer;
let rishi: Device;
let priya: Device;

beforeEach(async () => {
  server = seededServer();
  rishi = await linked(server, "m-rishi");
  priya = await linked(server, "m-priya");
  await rishi.sync();
  await priya.sync();
});

describe("sync", () => {
  it("starts from a snapshot of the band's songs and setlists", () => {
    expect(Object.keys(rishi.data.songs)).toHaveLength(5);
    expect(rishi.titles()[0]).toBe("Monsoon Highway");
    expect(rishi.data.cursor).not.toBeNull();
  });

  it("merges two people's setlist edits made at the same time", async () => {
    const rows = rishi.view.setlists[SET]!.rows;
    rishi.edit((d) => queueSetlistEdits(d, SET, [moveTo(rows, "r4", 0)]));
    priya.edit((d) => queueSetlistEdits(d, SET, [{ kind: "remove", id: "r2" }]));
    // Each sees their own change at once, before any sync.
    expect(rishi.titles()[0]).toBe("Late Train Home");
    expect(priya.titles()).not.toContain("Paper Lanterns");
    await rishi.sync();
    await priya.sync();
    await rishi.sync();
    expect(rishi.titles()).toEqual(priya.titles());
    expect(rishi.titles()[0]).toBe("Late Train Home");
    expect(rishi.titles()).not.toContain("Paper Lanterns");
    expect(rishi.data.outbox).toHaveLength(0);
  });

  it("brings in edits made on the Telegram page", async () => {
    server.editFromPage("g-demo", SET, [{ kind: "add", row: { id: "tg1", title: "Request from the crowd" }, after: null }]);
    await rishi.sync();
    expect(rishi.titles()[0]).toBe("Request from the crowd");
  });

  it("keeps changes made offline and sends them when back online", async () => {
    rishi.api.offline = true;
    rishi.edit((d) => queueSongPatch(d, "01DEMOSONG0000000000000001", { key: "A" }));
    rishi.edit((d) => queueSetlistEdits(d, SET, [{ kind: "remove", id: "b1" }]));
    const r = await rishi.sync();
    expect(r.complete).toBe(false);
    expect(rishi.data.outbox).toHaveLength(2);
    expect(rishi.view.songs["01DEMOSONG0000000000000001"]!.key).toBe("A");
    rishi.api.offline = false;
    expect((await rishi.sync()).complete).toBe(true);
    await priya.sync();
    expect(priya.view.songs["01DEMOSONG0000000000000001"]!.key).toBe("A");
    expect(priya.titles().some((t) => t.startsWith("|"))).toBe(false);
  });

  it("never doubles a change whose answer was lost (the retry is the same request)", async () => {
    rishi.edit((d) => queueSetlistEdits(d, SET, [{ kind: "add", row: { id: "new1", title: "Brand new" }, after: null }]));
    rishi.api.loseNextAnswer = true;
    expect((await rishi.sync()).complete).toBe(false);
    await rishi.sync();
    expect(rishi.titles().filter((t) => t === "Brand new")).toHaveLength(1);
    expect(
      server
        .snapshot(rishi.api.token, "g-demo")
        .setlists.find((s) => s.id === SET)!
        .rows.filter((r) => r.id === "new1"),
    ).toHaveLength(1);
  });

  it("creates songs made on the phone, and tells you when you replaced someone's change", async () => {
    const id = "01NEWSONG00000000000000001";
    rishi.edit((d) => queueSongPatch(d, id, { title: "Fresh One", key: "C", chart: "[C]la" }));
    await rishi.sync();
    await priya.sync();
    expect(priya.view.songs[id]!.title).toBe("Fresh One");
    // Both change the chart; Priya's lands first.
    priya.edit((d) => queueSongPatch(d, id, { chart: "[C]Priya's version" }));
    rishi.edit((d) => queueSongPatch(d, id, { chart: "[C]Rishi's version" }));
    await priya.sync();
    const r = await rishi.sync();
    expect(rishi.view.songs[id]!.chart).toBe("[C]Rishi's version");
    expect(r.notices).toEqual([
      expect.objectContaining({
        kind: "overwrote",
        title: "Fresh One",
        overwrote: [expect.objectContaining({ field: "chart", previous: "[C]Priya's version", by: "Priya" })],
      }),
    ]);
  });

  it("removes songs, and forgets a song never sent", async () => {
    rishi.edit((d) => queueSongRemove(d, "01DEMOSONG0000000000000005"));
    await rishi.sync();
    await priya.sync();
    expect(priya.view.songs["01DEMOSONG0000000000000005"]).toBeUndefined();
    rishi.api.offline = true;
    rishi.edit((d) => queueSongPatch(d, "01LOCALONLY000000000000001", { title: "Oops" }));
    rishi.edit((d) => queueSongRemove(d, "01LOCALONLY000000000000001"));
    expect(rishi.data.outbox).toHaveLength(0);
  });

  it("lets guests read but drops their writes with a notice", async () => {
    const sam = await linked(server, "m-guest");
    sam.data.band = { ...sam.data.band, role: "guest" };
    await sam.sync();
    sam.edit((d) => queueSetlistEdits(d, SET, [{ kind: "remove", id: "r1" }]));
    const r = await sam.sync();
    expect(r.notices[0]).toMatchObject({ kind: "dropped" });
    expect(sam.data.outbox).toHaveLength(0);
    expect(sam.titles()[0]).toBe("Monsoon Highway");
  });

  it("tells a member they became a guest", async () => {
    server.setGuest("g-demo", "m-priya", true);
    const r = await priya.sync();
    expect(priya.data.band.role).toBe("guest");
    expect(r.notices).toContainEqual({ kind: "role", band: expect.objectContaining({ role: "guest" }) });
  });

  it("starts again from a snapshot when the server forgot the history", async () => {
    server.editFromPage("g-demo", SET, [{ kind: "remove", id: "r1" }]);
    server.forgetHistory("g-demo");
    server.editFromPage("g-demo", SET, [{ kind: "remove", id: "r2" }]);
    // A cursor from before the floor.
    rishi.data = { ...rishi.data, cursor: "0" };
    await rishi.sync();
    expect(rishi.titles()).not.toContain("Paper Lanterns");
    expect(rishi.titles()[0]).toBe("Night Market Medley");
  });

  it("asks to link again when the token is revoked", async () => {
    await rishi.api.revoke();
    await expect(rishi.sync()).rejects.toBeInstanceOf(AuthLostError);
  });

  it("keeps rows' song links and medley parts through a round trip", () => {
    const medley = rishi.view.setlists[SET]!.rows.find((r) => r.id === "r3") as SongRow;
    expect(medley.parts?.map((p) => p.title)).toEqual(["Brass & Bicycles", "Firefly Waltz"]);
    expect(medley.parts?.[0]?.song_id).toBe("01DEMOSONG0000000000000003");
  });

  it("works with no server for the demo band", () => {
    const local = new Device(new MemoryApi(server), { id: "demo", title: "Demo", role: "member" });
    local.data = { ...local.data, local: true, setlists: rishi.data.setlists, songs: rishi.data.songs };
    local.edit((d) => queueSetlistEdits(d, SET, [{ kind: "remove", id: "r1" }]));
    expect(local.data.outbox).toHaveLength(0);
    expect(local.titles()[0]).toBe("Paper Lanterns");
  });
});
