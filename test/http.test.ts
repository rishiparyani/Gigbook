import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApiError, HttpApi, NetworkError } from "../src/api/client";
import { handle, seededServer } from "../mock/server";
import { emptyBand, queueSetlistEdits, sync, type BandData } from "../src/sync/engine";

let server: Server;
let base: string;
const api = seededServer();

beforeAll(async () => {
  server = createServer((req, res) => void handle(api, req, res));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("the client over HTTP against the mock server", () => {
  it("links with a code, syncs a band and sends an edit", async () => {
    api.issueCode("m-rishi", "http-code-1");
    const linked = await new HttpApi(base, null).link("http-code-1", "Test phone");
    expect(linked.member.name).toBe("Rishi");
    expect(linked.bands.map((b) => b.title)).toEqual(["The Demo Band"]);
    const client = new HttpApi(base, linked.token);
    let data: BandData = emptyBand(linked.bands[0]!);
    const io = { get: () => data, update: (fn: (d: BandData) => BandData) => void (data = fn(data)) };
    expect((await sync(client, io)).complete).toBe(true);
    expect(Object.keys(data.songs)).toHaveLength(5);
    data = queueSetlistEdits(data, "gig-blue-door:set", [{ kind: "remove", id: "b1" }]);
    await sync(client, io);
    expect(data.outbox).toHaveLength(0);
    expect(data.setlists["gig-blue-door:set"]!.rows.some((r) => r.id === "b1")).toBe(false);
  });

  it("keeps row fields the app doesn't know when it saves a row (a set sends the whole row)", async () => {
    api.editFromPage("g-demo", "rehearsal-thu:set", [
      {
        kind: "set",
        row: { id: "x2", title: "Brass & Bicycles", tag: "Bb", steps: [{ name: "Horns" }, { name: "Ch" }], from_the_future: 7 } as never,
      },
    ]);
    api.issueCode("m-priya", "http-code-2");
    const linked = await new HttpApi(base, null).link("http-code-2", "Test phone");
    const client = new HttpApi(base, linked.token);
    let data: BandData = emptyBand(linked.bands[0]!);
    const io = { get: () => data, update: (fn: (d: BandData) => BandData) => void (data = fn(data)) };
    await sync(client, io);
    const row = data.setlists["rehearsal-thu:set"]!.rows.find((r) => r.id === "x2")!;
    expect(row).toMatchObject({ steps: [{ name: "Horns" }, { name: "Ch" }], from_the_future: 7 });
    // The app changes the key, the way the row form does: the whole row with one field changed.
    data = queueSetlistEdits(data, "rehearsal-thu:set", [{ kind: "set", row: { ...row, tag: "C" } as never }]);
    await sync(client, io);
    const onPage = api
      .snapshot(linked.token, "g-demo")
      .setlists.find((s) => s.id === "rehearsal-thu:set")!
      .rows.find((r) => r.id === "x2");
    expect(onPage).toMatchObject({ tag: "C", steps: [{ name: "Horns" }, { name: "Ch" }], from_the_future: 7 });
  });

  it("turns errors into ApiError with the contract's codes", async () => {
    await expect(new HttpApi(base, null).link("nope-nope", "x")).rejects.toMatchObject({ status: 400, code: "code_invalid" });
    await expect(new HttpApi(base, "bad-token").me()).rejects.toBeInstanceOf(ApiError);
  });

  it("reports a server it can't reach as a network error", async () => {
    await expect(new HttpApi("http://127.0.0.1:9", null).me()).rejects.toBeInstanceOf(NetworkError);
  });
});
