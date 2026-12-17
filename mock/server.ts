/// <reference types="node" />
// `npm run mock`: the songbook API over HTTP on http://localhost:8787, backed by MemoryServer and
// seeded with the demo band. Point the app at it with EXPO_PUBLIC_API_URL=http://<your LAN IP>:8787.
//
// Sign-in: the mock prints link codes at start (one per bandmate). Type one into the app, or open
// gigbook://link?code=<code> on the device.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { API_PREFIX } from "../src/api/contract";
import { DEMO_SETLISTS, DEMO_SONGS } from "../src/demo/seed";
import { HttpError, MemoryServer } from "./memoryServer";

export function seededServer() {
  const s = new MemoryServer();
  s.addMember("m-rishi", "Rishi");
  s.addMember("m-priya", "Priya");
  s.addMember("m-guest", "Sam (guest)");
  s.addGroup("g-demo", "The Demo Band", ["m-rishi", "m-priya", "m-guest"], ["m-guest"]);
  const priyaToken = (() => {
    s.issueCode("m-priya", "seed-priya");
    return s.link("seed-priya", "seed").token;
  })();
  for (const song of DEMO_SONGS) {
    const { id, version: _v, updated_at: _u, updated_by: _b, ...fields } = song;
    s.putSong(priyaToken, "g-demo", id, { fields }, `seed-${id}`);
  }
  for (const set of DEMO_SETLISTS) s.putSetlistFromPage("g-demo", set, "Rishi");
  return s;
}

/** Handles one request against `api`. Exported for tests. */
export async function handle(api: MemoryServer, req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, body?: unknown) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    });
    res.end(body === undefined ? "" : JSON.stringify(body));
  };
  if (req.method === "OPTIONS") return send(204);
  const url = new URL(req.url ?? "/", "http://localhost");
  // Test-only: what the Telegram side does (someone leaves the group). Not part of the contract.
  if (req.method === "POST" && url.pathname === "/__mock/leave") {
    api.removeFromGroup(url.searchParams.get("group") ?? "", url.searchParams.get("member") ?? "");
    return send(204);
  }
  if (!url.pathname.startsWith(API_PREFIX)) return send(404, { error: "not_found", message: "Not here" });
  const path = url.pathname.slice(API_PREFIX.length);
  const auth = req.headers.authorization;
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  const key = (req.headers["idempotency-key"] as string | undefined) ?? null;
  let body: any = undefined;
  if (req.method === "POST" || req.method === "PUT") {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "null");
    } catch {
      return send(400, { error: "validation_failed", message: "Body is not JSON" });
    }
  }
  const m = (re: RegExp) => re.exec(path)?.slice(1).map(decodeURIComponent);
  try {
    let p: string[] | undefined;
    if (req.method === "POST" && path === "/link") return send(200, api.link(String(body?.code ?? ""), String(body?.device_name ?? "")));
    if (req.method === "GET" && path === "/me") return send(200, api.me(token));
    if (req.method === "DELETE" && path === "/token") return (api.revoke(token), send(204));
    if (req.method === "GET" && (p = m(/^\/bands\/([^/]+)\/snapshot$/))) return send(200, api.snapshot(token, p[0]!));
    if (req.method === "GET" && (p = m(/^\/bands\/([^/]+)\/changes$/)))
      return send(200, api.changes(token, p[0]!, url.searchParams.get("since") ?? ""));
    if (req.method === "POST" && (p = m(/^\/bands\/([^/]+)\/setlists\/([^/]+)\/edits$/)))
      return send(200, api.editSetlist(token, p[0]!, p[1]!, body ?? {}, key));
    if (req.method === "PUT" && (p = m(/^\/bands\/([^/]+)\/songs\/([^/]+)$/)))
      return send(200, api.putSong(token, p[0]!, p[1]!, body, key));
    if (req.method === "DELETE" && (p = m(/^\/bands\/([^/]+)\/songs\/([^/]+)$/)))
      return (api.removeSong(token, p[0]!, p[1]!, key), send(204));
    return send(404, { error: "not_found", message: "No such route" });
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.code, message: e.message });
    console.error(e);
    return send(500, { error: "server_error", message: "Mock server error" });
  }
}

if (process.argv[1] && /server\.ts$/.test(process.argv[1])) {
  const api = seededServer();
  const port = Number(process.env.PORT ?? 8787);
  for (const [member, name] of [
    ["m-rishi", "Rishi"],
    ["m-priya", "Priya"],
    ["m-guest", "Sam (guest)"],
  ] as const) {
    const code = `${name.split(" ")[0]!.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`;
    api.issueCode(member, code, 24 * 3600_000);
    console.log(`Link code for ${name}: ${code}`);
  }
  createServer((req, res) => void handle(api, req, res)).listen(port, () =>
    console.log(`Songbook mock API on http://localhost:${port}${API_PREFIX}`),
  );
}
