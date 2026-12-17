# Gigbook

The band's songbook for the stage, on iPhone, iPad and Android. Charts are shown in the right key,
big and dark, and the app works with no signal. Setlists and songs sync both ways with the band's
Telegram gig pages on Gigspree.

Built with Expo (SDK 58), React Native and Expo Router.

## What it does

- **Setlists from the gig pages.** Every numbered list on a gig's Telegram page shows up as a setlist,
  including set breaks, medleys and the key the band plays each song in that night.
  - Members can reorder the list, add songs, set keys and notes, add breaks and take rows off.
  - Changes go to the Telegram page, and changes made there come back to the app.
- **The band's song list.** Each song has its title, artist, key, tempo, capo, length, arrangement,
  notes and a ChordPro chart, and it is shared by everyone in the group.
- **Stage reading:**
  - a true-black stage theme with amber chords;
  - text size set per device;
  - transpose, with each song shown in the setlist's key automatically;
  - capo shapes;
  - a lyrics-only mode for singers;
  - auto-scroll timed to the song's length;
  - the screen kept awake.
- **Gig mode.** Plays the setlist full screen:
  - move between songs by swiping, tapping the screen edges or pressing a Bluetooth page turner (it
    scrolls a long song first, then goes to the next one);
  - shows the next song and its key at the bottom.
  - The setlist stays still while you play: if someone changes it mid-set, a banner offers the new order.
- **Offline first.** The band's whole songbook is kept on the device (SQLite). Edits made offline wait in an outbox and are sent
  when the network returns. Two people editing at once both land: setlist edits are operations on
  row ids, and for songs the last write wins per field, with an "Undo" when you replaced someone's change.
- **Telegram sign-in.** Send `/songbook` to the Gigspree bot and open the link it messages you. Guests in
  the group can read and play, but not change anything.
- **Tablets.** On iPad and Android tablets, lists and songs sit side by side.

## Status

- **App:** ready to try with the demo band or the mock server.
- **Gigspree Worker:** does not have the songbook API yet. The contract is
  [docs/api-contract.md](docs/api-contract.md), with the zod source in `src/api/contract.ts`, and it
  is being built in the assistant repo. Until it ships, use the mock server below.
- **Not verified on real devices yet:** tried in the web build (phone and iPad sizes) and with unit
  tests. TestFlight builds are set up (below) and wait for the Apple secrets. Page-turner support needs a development or store build, because Expo Go lacks the native
  key-event module.

## Develop

```bash
npm install
npm start            # Expo dev server (press i / a / w)
npm run mock         # the songbook API on :8787, seeded; prints link codes
npm run check        # typecheck, lint and unit tests at once (~4 s)
npm test             # vitest: chords, setlist edits, sync, HTTP client
npm run e2e          # builds the web app against the mock and drives it in Chromium (24 checks, ~40 s:
                     # demo, songs, setlists, gig mode, settings, two phones, offline, guest, leaving)
```

To use the mock server from a phone, run `EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:8787 npm start`. Then
tap *Link with the band's Telegram* and type a code that `npm run mock` printed.

You can also tap **Try the demo band** to use the app with made-up songs that stay on the device, with no server at all.

### TestFlight (iPhone and iPad)

`.github/workflows/ios.yml` builds the app on GitHub's Mac runners (no EAS), the same way Gigspree ships.
It runs on its own when changes land on `main`, or by hand on any branch (Actions → iOS → Run workflow),
never on pull requests. Each run:

1. runs `expo prebuild` for iOS, with build number 1000 + the run number (`app.config.js` puts it in Info.plist);
2. installs the pods and checks that the page-turner module (`ExpoKeyEvent`) is among them;
3. archives a Release build signed automatically with the App Store Connect API key (`-allowProvisioningUpdates`);
4. exports and uploads it to TestFlight for internal testing only (`ExportOptions.plist`);
5. revokes the Apple Development certificate the run made (`scripts/apple-dev-certs.mjs`), because Apple
   limits how many an account may have.

The build talks to `https://gigspree.in`. Until the Worker has the songbook API, only the demo band works
there.

**One-time steps (Rishi):**

1. In Certificates, Identifiers & Profiles, register the App ID `in.gigspree.gigbook` with the
   **Associated Domains** capability on.
2. In App Store Connect, create the app *Gigbook* with that bundle ID.
3. In this repo's Settings → Secrets and variables → Actions, add `ASC_KEY_ID`, `ASC_ISSUER_ID`,
   `ASC_KEY_P8` (the whole `.p8` file, header lines included) and `APPLE_TEAM_ID`. These are the same
   values as in the assistant repo. Repository secrets work. The job uses the `production` environment,
   so secrets in that environment work too. If you give that environment branch rules, allow this branch.
4. Run the workflow (Actions → iOS → Run workflow), or push to the branch. Until the secrets exist the
   job skips itself. When the run is green, the build shows in TestFlight after Apple finishes
   processing it, usually 5 to 15 minutes later.

### Other builds

Native folders are generated (`ios/` and `android/` are git-ignored). EAS profiles also exist:

```bash
npx eas-cli@latest build --profile development --platform ios      # dev client, needed for page turners
npx eas-cli@latest build --profile preview --platform android      # APK to share with the band
npx eas-cli@latest build --profile production --platform all
```

The app is `in.gigspree.gigbook` on both stores, and its link scheme is `gigbook://`. The universal link
`https://gigspree.in/songbook/link` also needs the matching `apple-app-site-association` and
`assetlinks.json` files on gigspree.in (Worker side).

## Layout

| Path | What |
| --- | --- |
| `src/api/contract.ts` | The songbook API v1 (zod), shared with the mock |
| `src/api/client.ts` | HTTP client (`HttpApi`), errors |
| `src/sync/` | Sync engine (outbox, changes feed, optimistic view) and setlist edit rules |
| `src/music/chordpro.ts` | ChordPro parsing, transposing (from the Gigspree web app's music module) |
| `src/model/` | Setlist → gig pages (medleys, breaks, keys), song search |
| `src/state/store.ts` | App state, persistence, sync triggers |
| `src/storage/` | SQLite (native) / localStorage (web), secure token storage |
| `src/app/` | Screens (Expo Router) |
| `src/ui/` | Chart renderer, song view, setlist panel, theme |
| `mock/` | In-memory reference server and HTTP mock |
| `test/` | Unit and integration tests |
| `e2e/` | Browser end-to-end checks against the mock |
| `app.config.js`, `ExportOptions.plist`, `scripts/apple-dev-certs.mjs`, `.github/workflows/ios.yml` | TestFlight builds |
