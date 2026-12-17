# Songbook API v1 (Gigbook ⇄ Gigspree Worker)

This is the contract between **Gigbook** (the React Native songbook app in this repo) and the
**Gigspree Worker** (the `assistant` repo, served from gigspree.in). The Worker side is not built
yet. The TypeScript/zod definitions in [`src/api/contract.ts`](../src/api/contract.ts) are the
source of truth. [`mock/server.ts`](../mock/server.ts) implements this contract in memory, so the
app can be developed and tested before the Worker has it.

Base path: `https://gigspree.in/api/songbook/v1`. JSON in and out, UTF-8.

## Where the data comes from

| In the app        | On Gigspree                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| Band              | A Telegram group linked to Gigspree                                                             |
| Gig               | A page of that group (`telegram_page_*`)                                                        |
| Setlist           | A numbered `list` block on that page (`ListBlockSchema`)                                        |
| Setlist row       | `ListRowSchema` row: `title`, `sub`, `tag` (the key), `note`, `people`, `links`, `parts`        |
| Medley            | A row with `parts` (up to 12)                                                                   |
| Set break         | A row with only `divider`                                                                       |
| Band song         | **New:** the band song list, shared by the whole group (planned in the dashboard work)          |
| Arrangement       | The song's free-text `arrangement`; a row's or medley part's own `steps` win for that night (owner OK, 2026-12-17) |
| Steps             | Up to 24 `{name ≤ 24 chars, note ≤ 40 chars}` on a row and on each medley part (PR 299). A part's steps win over its row's |
| Chart             | **New:** a ChordPro `chart` field on the band song (owner's decision, 2026-12-17)              |

**Additions this contract asks for** (everything else exists today):

1. The band song list, per group, with the fields of `SongFieldsSchema`: `title`, `artist`,
   `key`, `tempo_bpm`, `capo`, `duration_s`, `notes`, `arrangement`, `chart` (ChordPro, ≤ 64 KB) and
   `tags`. Every song has a `version` that goes up by one with each change, plus `updated_at` and `updated_by`.
2. An optional `song_id` on list rows and on medley parts. It ties a setlist row to a band song.
   The Telegram page can keep ignoring it. It must still keep it when a row is edited (a `set` from the
   page sends the whole row, so the page has to round-trip fields it doesn't show). Rows without it
   are matched to songs by title in the app.
   **Both sides keep row fields they don't know.** The app reads rows and parts as loose objects and
   sends them back whole in a `set`, so a field added to the page later (as `steps` was) is never
   erased by an edit from the app. The Worker should do the same with fields the app adds.
3. A change counter per group, so the app can ask "what changed since N" (see Changes).
4. Member tokens for the app (see Sign-in).

## Sign-in: a one-time link from the bot, then a member token

Bandmates are Telegram members, not Gigspree accounts.

1. A member sends `/songbook` in the group, or DMs it to the bot. The bot answers **in a DM** with a
   button to `https://gigspree.in/songbook/link?c=<code>`. That page opens
   `gigbook://link?code=<code>` in the app (or shows the code to type in).
   - The code is single-use, valid for 10 minutes, and at least 8 random characters.
   - The code is tied to the Telegram user who asked for it.
2. `POST /link` `{code, device_name}` → `200 {token, member: {id, name}, bands: Band[]}`
   - `400 code_invalid` when the code is wrong, used or expired.
3. Every other call sends `Authorization: Bearer <token>`.
   - The token is opaque. Store it **hashed**, with `last_used_at` (to the day is enough).
   - It is scoped to that one Telegram user and covers every group they are in.
   - The app keeps it in the Keychain/Keystore (`expo-secure-store`).
4. `DELETE /token` revokes the token it is sent with (sign out).
   - The bot's `/songbook revoke` revokes all of that member's tokens.
   - Membership is checked on every call, from a cache of at most **5 minutes** per member. So leaving the
     group, or being made a guest, takes effect within 5 minutes. Revoking a token (`DELETE /token`,
     `/songbook revoke`) takes effect at once, because tokens are not cached.

Rules, the same as the Telegram page's:
- Anyone Telegram says is in the group may read and edit.
- **Guests** (`telegram_guests`) may only read. Writes return `403 read_only`.
- A group the member is not in returns `404 not_found` (never 403).

`GET /me` → `{member, bands}`. The app calls it at start and when it comes back online.

Telegram gives a bot no list of a person's groups. So `bands` lists the groups where the server has
seen this person: they wrote there, opened a page there, or sent `/songbook` there. A silent member
sees a band only after sending `/songbook` in its group. The app's Settings screen says so ("Missing a
band? Send /songbook in that band's Telegram group").

## Reading

`GET /bands/:band/snapshot` → `{band, cursor, songs: Song[], setlists: Setlist[]}`

- `songs`: every band song that isn't deleted, with charts. The app keeps them all offline.
- `setlists`: every list block on the group's pages that are not removed, newest gig first. A
  page's gig details (`title`, `starts_at`, `place`) come from its header.

`GET /bands/:band/changes?since=<cursor>` → `{cursor, changes: Change[], more}`

- A change is one of:
  - `{kind:"song", song}`
  - `{kind:"song_removed", id}`
  - `{kind:"setlist", setlist}` (the whole list as it is now)
  - `{kind:"setlist_removed", id}`
  - `{kind:"band", band}` (the member's role changed)
- Changes come in the order they happened. Only the latest state of each thing is needed, so
  the server may coalesce changes.
- At most 200 changes come per response. `more: true` means the app should call again at once with the new cursor.
- History is kept for **30 days**. An older cursor (or one the server can't read) gets `410 cursor_expired`, and the app then fetches the snapshot again.
- The app polls when it starts, when it comes back to the foreground, when the network returns, and
  every **60 s** while the app is in the foreground and the network is up. It also polls after each of
  its own writes, and never in the background. Live push (WebSocket) is for v2.
- An empty `/changes` answer should be cheap: one indexed read of the group's counter. That is
  what most polls get.

## Writing

Every write sends an `Idempotency-Key` header: a random id made on the device and kept with the
outbox entry, so a retry is safe. A repeated key with the same body returns the first answer. A
repeated key with a different body returns `422 idempotency_mismatch`. Keep keys for at least 24 h.

### Setlists: edits are operations, not whole lists

`POST /bands/:band/setlists/:setlist/edits`
`{edits: ListEdit[], base_rev}` → `{setlist, applied: boolean[]}`

- A `ListEdit` is one of:
  - `{kind:"move", id, after}`
  - `{kind:"set", row}`
  - `{kind:"add", row, after}`
  - `{kind:"remove", id}`
- These are exactly the Telegram page's edit shapes, applied with the same `applyListEdit`, one
  after another, to the list **as it is now**. They name rows by id, so two people editing at once
  both land. `base_rev` is only for logging.
- An edit that changes nothing gives `applied: false`. Examples: the row is gone, the move is already
  in place, or the list has 150 rows.
- Every change to the list goes through the page's usual path: `page_changes`, telling the group
  when the page has `notify`, and the audit log.
- The response carries the whole list after the edits. `setlist:id` is `<page>:<block id>`, URL-encoded.

### Band songs

`PUT /bands/:band/songs/:song`
`{fields, base_version?}` → `{song, overwrote: Overwrite[]}`

- The app chooses the song id when creating a song, so songs can be made offline.
- **Create:** the id doesn't exist yet. `fields.title` is required. `409 id_taken` if the id was
  used and then removed.
- **Update:** only the fields sent change. `null` clears an optional field.
- **Conflicts:** the last write wins per field. When a field this write sets was changed by someone
  else after `base_version`, the server still applies the write. It reports the value it replaced
  in `overwrote: [{field, previous, by, at}]`, and the app shows "You replaced Priya's change to
  the chart" with an option to restore. This needs the server to keep, per song, the version at
  which each field last changed (and by whom).
- Limits: 2000 songs per band, and the chart is at most 64 KB.

`DELETE /bands/:band/songs/:song` → `204`. This is a soft delete. Setlist rows that pointed at the song keep
their title.

## Errors

`{error, message}` with the codes in `ErrorCodes`:

| Status | `error`                |
| ------ | ---------------------- |
| 400    | `validation_failed`    |
| 400    | `code_invalid`         |
| 400    | `limit_reached`        |
| 409    | `id_taken`             |
| 401    | `unauthorized`         |
| 403    | `read_only`            |
| 404    | `not_found`            |
| 410    | `cursor_expired`       |
| 422    | `idempotency_mismatch` |
| 429    | `rate_limited`         |

The app retries 429 and 5xx with backoff. It drops a write after a 400, 403, 404 or 422 and tells the
person. On a 401 it asks them to link again.

## Security notes for the Worker

- One authorization step for every route: token → member → Telegram membership of the group (and guest
  status) → band. A non-member gets 404.
- Store token hashes, not tokens. Tokens can be revoked by the member (`DELETE /token`, `/songbook
  revoke`) and by the group's admin.
- Link codes are single-use and short-lived. Rate-limit `POST /link` per IP.
- Charts and notes are untrusted text. The app renders them as text only, never as HTML.
