// Talking to the songbook API. `Api` is what the sync engine needs; `HttpApi` speaks it over HTTP
// to the Worker (or the mock server). Responses are checked against the contract, so a server
// that drifts from it fails loudly here and not halfway down a screen.
import type { z } from "zod";
import {
  API_PREFIX,
  ChangesResponseSchema,
  ErrorSchema,
  LinkResponseSchema,
  MeResponseSchema,
  SetlistEditResponseSchema,
  SnapshotSchema,
  SongWriteResponseSchema,
  type ChangesResponse,
  type ErrorCode,
  type ListEdit,
  type LinkResponse,
  type MeResponse,
  type SetlistEditResponse,
  type Snapshot,
  type SongPatch,
  type SongWriteResponse,
} from "./contract";

export interface Api {
  link(code: string, deviceName: string): Promise<LinkResponse>;
  me(): Promise<MeResponse>;
  revoke(): Promise<void>;
  snapshot(band: string): Promise<Snapshot>;
  changes(band: string, since: string): Promise<ChangesResponse>;
  editSetlist(band: string, setlist: string, edits: ListEdit[], baseRev: number, key: string): Promise<SetlistEditResponse>;
  putSong(band: string, song: string, patch: SongPatch, key: string): Promise<SongWriteResponse>;
  removeSong(band: string, song: string, key: string): Promise<void>;
}

/** The server answered with an error. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "server_error" | "bad_response",
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
  /** Worth trying again later (the request may succeed unchanged). */
  get transient() {
    return this.status === 429 || this.status >= 500;
  }
}

/** The request never got an answer (offline, DNS, timeout). Always worth trying again. */
export class NetworkError extends Error {
  readonly transient = true;
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

export const isTransient = (e: unknown) => e instanceof NetworkError || (e instanceof ApiError && e.transient);

type Fetch = typeof fetch;

export class HttpApi implements Api {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string | null,
    private readonly fetchImpl: Fetch = (...a) => fetch(...a),
    private readonly timeoutMs = 15000,
  ) {}

  private async call<S extends z.ZodTypeAny>(
    method: string,
    path: string,
    schema: S | null,
    body?: unknown,
    idempotencyKey?: string,
    timeoutMs = this.timeoutMs,
  ): Promise<z.infer<S>> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(this.baseUrl.replace(/\/+$/, "") + API_PREFIX + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new NetworkError(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text().catch(() => "");
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }
    if (!res.ok) {
      const err = ErrorSchema.safeParse(json);
      if (err.success) throw new ApiError(res.status, err.data.error, err.data.message);
      throw new ApiError(res.status, "server_error", `HTTP ${res.status}`);
    }
    if (!schema) return undefined as z.infer<S>;
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiError(res.status, "bad_response", `Unexpected answer from ${method} ${path}`);
    return parsed.data;
  }

  link(code: string, deviceName: string) {
    return this.call("POST", "/link", LinkResponseSchema, { code, device_name: deviceName });
  }
  me() {
    return this.call("GET", "/me", MeResponseSchema);
  }
  async revoke() {
    await this.call("DELETE", "/token", null);
  }
  snapshot(band: string) {
    // The whole songbook with charts: give a slow connection time.
    return this.call("GET", `/bands/${enc(band)}/snapshot`, SnapshotSchema, undefined, undefined, 90_000);
  }
  changes(band: string, since: string) {
    return this.call("GET", `/bands/${enc(band)}/changes?since=${enc(since)}`, ChangesResponseSchema);
  }
  editSetlist(band: string, setlist: string, edits: ListEdit[], baseRev: number, key: string) {
    return this.call(
      "POST",
      `/bands/${enc(band)}/setlists/${enc(setlist)}/edits`,
      SetlistEditResponseSchema,
      { edits, base_rev: baseRev },
      key,
    );
  }
  putSong(band: string, song: string, patch: SongPatch, key: string) {
    return this.call("PUT", `/bands/${enc(band)}/songs/${enc(song)}`, SongWriteResponseSchema, patch, key);
  }
  async removeSong(band: string, song: string, key: string) {
    await this.call("DELETE", `/bands/${enc(band)}/songs/${enc(song)}`, null, undefined, key);
  }
}

const enc = encodeURIComponent;
