// The Api interface over MemoryServer, in process, for tests.
import { ApiError, NetworkError, type Api } from "../src/api/client";
import { HttpError, type MemoryServer } from "../mock/memoryServer";

const wrap = <T>(f: () => T): Promise<T> => {
  try {
    // A JSON round trip, as over the wire: the device never shares objects with the server.
    const r = f();
    return Promise.resolve(r === undefined || r === null ? (r as T) : JSON.parse(JSON.stringify(r)));
  } catch (e) {
    if (e instanceof HttpError) return Promise.reject(new ApiError(e.status, e.code, e.message));
    return Promise.reject(e);
  }
};

export class MemoryApi implements Api {
  /** Set to make calls fail as if offline. */
  offline = false;
  /** Set to make the next write reach the server but lose the answer on the way back. */
  loseNextAnswer = false;
  constructor(
    private readonly s: MemoryServer,
    public token: string | null = null,
  ) {}
  private go<T>(f: () => T, write = false): Promise<T> {
    if (this.offline) return Promise.reject(new NetworkError("offline"));
    if (write && this.loseNextAnswer) {
      this.loseNextAnswer = false;
      try {
        f();
      } catch {
        /* the answer is lost either way */
      }
      return Promise.reject(new NetworkError("connection reset"));
    }
    return wrap(f);
  }
  link(code: string, deviceName: string) {
    return this.go(() => this.s.link(code, deviceName));
  }
  me() {
    return this.go(() => this.s.me(this.token));
  }
  revoke() {
    return this.go(() => this.s.revoke(this.token));
  }
  snapshot(band: string) {
    return this.go(() => this.s.snapshot(this.token, band));
  }
  changes(band: string, since: string) {
    return this.go(() => this.s.changes(this.token, band, since));
  }
  editSetlist(band: string, setlist: string, edits: any, baseRev: number, key: string) {
    return this.go(() => this.s.editSetlist(this.token, band, setlist, { edits, base_rev: baseRev }, key), true);
  }
  putSong(band: string, song: string, patch: any, key: string) {
    return this.go(() => this.s.putSong(this.token, band, song, patch, key), true);
  }
  removeSong(band: string, song: string, key: string) {
    return this.go(() => this.s.removeSong(this.token, band, song, key), true);
  }
}
