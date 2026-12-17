// Made-up songs and a gig for the demo band and the mock server. The words are written for this
// app (no real song's lyrics), so they can ship.
import type { ListRow, Setlist, Song } from "../api/contract";

const T = "2026-12-01T10:00:00.000Z";

export const DEMO_SONGS: Song[] = [
  {
    id: "01DEMOSONG0000000000000001",
    title: "Monsoon Highway",
    artist: "The Demo Band",
    key: "G",
    tempo_bpm: 96,
    duration_s: 222,
    capo: 0,
    arrangement: "Intro ×2 (keys only) · V1 · Ch · V2 · Ch · Solo: guitar over verse · Ch ×2 · Outro on G",
    notes: "Count in 4. Hold the last G.",
    tags: ["opener"],
    chart: `{title: Monsoon Highway}
{key: G}
{c: Intro – keys}
[G] [D/F#] [Em] [C]

{sov: Verse 1}
[G]Headlights on the [D/F#]wet black road
[Em]Every mile a [C]story told
[G]Rain is drumming [D/F#]on the roof
[Em]Sing it loud, we [C]need no proof
{eov}

{soc}
[C]Ride the [D]monsoon [G]highway
[Em]Wipers keep the [C]time
[C]Every [D]town we're [Em]passing [C]through
Is [D]one more line [G]in our rhyme
{eoc}

{sov: Verse 2}
[G]Chai stall glow at [D/F#]half past two
[Em]Strings are tuned and the [C]night is new
[G]Turn it up, the [D/F#]road is wide
[Em]Bring the whole band [C]for the ride
{eov}

{c: Solo – guitar over verse chords}

{soc}
[C]Ride the [D]monsoon [G]highway
{eoc}`,
    version: 1,
    updated_at: T,
    updated_by: "Rishi",
  },
  {
    id: "01DEMOSONG0000000000000002",
    title: "Paper Lanterns",
    artist: "The Demo Band",
    key: "Dm",
    tempo_bpm: 72,
    duration_s: 260,
    arrangement: "Intro (guitar arpeggio) · V1 · V2 · Ch · Bridge · Ch · Tag",
    notes: "Brushes on drums. Vocals soft on V1.",
    chart: `{title: Paper Lanterns}
{key: Dm}
[Dm] [Bb] [F] [C]

Verse 1:
[Dm]Paper lanterns [Bb]on the line
[F]Glowing like they [C]know the time
[Dm]Every wish we [Bb]wrote in ink
[F]Floating further [C]than we think

[Chorus]
[Bb]Let them [C]rise, let them [Dm]go
[Bb]Over [C]rooftops, [F]soft and slow
[Gm]Light the [Bb]sky above the [C]town
And [Bb]never bring them [C]down

{c: Bridge – half time}
[Gm]Hold on [Bb]  [F]hold on [C]
[Gm]Let it [Bb]all [C]glow`,
    version: 1,
    updated_at: T,
    updated_by: "Priya",
  },
  {
    id: "01DEMOSONG0000000000000003",
    title: "Brass & Bicycles",
    artist: "The Demo Band",
    key: "Bb",
    tempo_bpm: 128,
    duration_s: 185,
    arrangement: "Horn hits on 1 · V · Ch · V · Ch · Breakdown (bass + drums) · Ch ×2",
    chart: `{key: Bb}
{sov}
[Bb]Bells are ringing [Eb]down the lane
[Bb]Brass is shining [F]in the rain
[Gm]Pedal faster, [Eb]don't look back
[Bb]Ride the [F]rhythm [Bb]track
{eov}

{soc}
[Eb]Ba-da [F]ba, [Bb]ba-da [Gm]ba
[Eb]Everybody [F]sing it [Bb]now
{eoc}`,
    version: 1,
    updated_at: T,
  },
  {
    id: "01DEMOSONG0000000000000004",
    title: "Late Train Home",
    artist: "The Demo Band",
    key: "E",
    tempo_bpm: 84,
    capo: 2,
    duration_s: 240,
    notes: "Capo 2 on acoustic (D shapes).",
    chart: `{key: E}
{capo: 2}
[E]Last train [B]rolling, [C#m]platform [A]light
[E]Ticket [B]folded, [A]holding [E]tight
[C#m]Window [A]shows the [E]city [B]glow
[A]Late train [B]home, [E]take it slow`,
    version: 1,
    updated_at: T,
  },
  {
    id: "01DEMOSONG0000000000000005",
    title: "Firefly Waltz",
    artist: "The Demo Band",
    key: "A",
    tempo_bpm: 108,
    duration_s: 150,
    arrangement: "3/4 · Accordion melody first time, everyone second",
    chart: `{key: A}
{c: 3/4 time}
[A]One two three, the [E]fireflies dance
[F#m]One two three, we [D]take our chance
[A]Round the fire and [E]round again
[D]One two [E]three, my [A]friend`,
    version: 1,
    updated_at: T,
  },
];

const rows: ListRow[] = [
  { id: "r1", title: "Monsoon Highway", sub: "The Demo Band", tag: "G", song_id: DEMO_SONGS[0]!.id, note: "Count in 4" },
  { id: "r2", title: "Paper Lanterns", sub: "The Demo Band", tag: "Dm", song_id: DEMO_SONGS[1]!.id },
  {
    id: "r3",
    title: "Night Market Medley",
    tag: "Bb",
    note: "No gap between parts",
    parts: [
      { title: "Brass & Bicycles", tag: "Bb", song_id: DEMO_SONGS[2]!.id },
      { title: "Firefly Waltz", tag: "A", song_id: DEMO_SONGS[4]!.id, note: "Drop to 3/4 on the horn cue" },
    ],
  },
  { id: "b1", divider: "Break · 15 min" },
  {
    id: "r4",
    title: "Late Train Home",
    sub: "The Demo Band",
    tag: "E",
    song_id: DEMO_SONGS[3]!.id,
    people: [{ role: "Lead", name: "Priya" }],
    steps: [
      { name: "Intro", note: "acoustic only" },
      { name: "V1" },
      { name: "Ch" },
      { name: "V2" },
      { name: "Ch ×2" },
      { name: "Outro", note: "ritardando" },
    ],
  },
  { id: "r5", title: "Monsoon Highway", sub: "Encore – faster", tag: "A", song_id: DEMO_SONGS[0]!.id, spare: true },
];

export const DEMO_SETLISTS: Setlist[] = [
  {
    id: "gig-blue-door:set",
    heading: "Setlist",
    gig: { page: "gig-blue-door", title: "The Blue Door Café", starts_at: "2026-12-20T20:30:00+05:30", place: "Bandra, Mumbai" },
    rev: 1,
    rows,
    updated_at: T,
    updated_by: "Rishi",
  },
  {
    id: "rehearsal-thu:set",
    heading: "Run-through",
    gig: { page: "rehearsal-thu", title: "Thursday rehearsal", starts_at: "2026-12-18T19:00:00+05:30", place: "Studio 9" },
    rev: 1,
    rows: [
      { id: "x1", title: "Paper Lanterns", tag: "Em", song_id: DEMO_SONGS[1]!.id, note: "Trying it a tone up for Priya" },
      { id: "x2", title: "Brass & Bicycles", tag: "Bb", song_id: DEMO_SONGS[2]!.id },
      { id: "x3", title: "Something new", sub: "Not in the song list yet", note: "Bring ideas" },
    ],
    updated_at: T,
  },
];

export const DEMO_BAND = { id: "demo", title: "The Demo Band", role: "member" as const };
