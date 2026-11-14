# Piano Tutor — architecture & design

A browser app (React + TypeScript + Vite) that connects to a digital piano over USB MIDI (Web MIDI,
Chrome/Edge), synthesizes its own backing with Web Audio, can drive keyboards with lit keys, and stores
profiles locally on the computer (localStorage + IndexedDB, with JSON export/import as backup).

## Design principles (the "keep the spark" rules)

1. **Sound like music from minute one.** The app fills in what the learner can't play yet (drums, bass,
   the other hand). Level 1 of anything should already sound like a song.
2. **Quick wins with common progressions.** The learning path starts with I–V–vi–IV in C (white keys)
   in whole notes, then changes ONE thing at a time: new rhythm on known chords, or new chords in a known
   rhythm — never both.
3. **Recognisable songs.** A song's default arrangement is its own feel; remixes into other styles are
   opt-in. Imported MIDI parts and recorded snippets are simplified by *moving* detail to the app (level 1
   = the right-hand pattern, the app plays the left hand; level 2 adds the bass; level 3 = the full part),
   never replaced by a generic pattern.
4. **Measure what accompanists struggle with.** Chord-change gap per transition (e.g. "G→Am 180 ms"),
   steadiness, evenness of touch. Feedback is specific and never shaming.
5. **Progress you can hear.** Every session is recorded; "Day 1 vs today" playback. The "overnight
   effect" is shown when a hard transition got faster after sleep.
6. **Scaffolding fades.** Guide lights: full → chord changes only → anchor note → hint on hesitation →
   off, adapted automatically.
7. **Gentle habits.** Short sessions (default 10 min) that end on a success; "days played this week"
   instead of a streak that can break; the app wakes up when the piano is connected.
8. **2–3 active songs** (stretch / comfort / fun). When struggle becomes unproductive the coach suggests
   one slow try, then a switch. Finished songs graduate to the repertoire.
9. **Patterns and colour are first-class.** Song = harmony (chord chart) × pattern (style) × colour
   (decoration techniques). Each layer can be learned on its own and combined freely.
10. **Memory game from the song being learned**: musical call & response, difficulty grows in subtlety,
    not length.

## Module map

| Module | Responsibility |
|---|---|
| `core/types.ts` | Shared domain types (the contract) |
| `core/theory.ts` | Notes, chords, keys, roman numerals, chord recognition, key detection |
| `core/voicing.ts` | Voice-led RH voicings, bass notes, inversions |
| `core/patterns.ts` | Style library + arrangement engine (chart × style → notes + steps) |
| `core/curriculum.ts` | Progressions, built-in songs, learning path |
| `core/colour.ts` | Colour techniques, chart transformations, played-chord feedback |
| `midi/midiIO.ts` | Web MIDI in/out, computer-keyboard & on-screen input |
| `midi/midiFile.ts` | SMF parse/write, import a reference part, the 3-level ladder (`reduceReference`: learner's notes + `backingNotes` / `Step.backing` the app plays) |
| `midi/snippet.ts` | Recorded snippets: tempo, beat tracking, metre, pickup and quantising of a free take (`analyseSnippet`), then a `'recorded'` Song via the MIDI import pipeline (`snippetToSong`) |
| `midi/recorder.ts` | Session recording |
| `lights/guide.ts` | What to light (pure), adaptive fade |
| `lights/drivers.ts` | Lit-key MIDI driver, channel probe |
| `audio/audioEngine.ts` | Web Audio synth, drums, backing scheduler; plays the rest of an imported part (`backingTimeline` part `'rest'`, wait-mode `step.backing`) |
| `practice/engine.ts` | Wait / play-along scoring engine (pure, time injected) |
| `practice/coach.ts` | Adaptive tempo, struggle, stages, overnight effect, switching |
| `practice/memoryGame.ts` | Memory game generator + state machine |
| `profile/store.ts` | Profiles (localStorage), export/import |
| `profile/recordings.ts` | Recordings (IndexedDB) |
| `ui/` | React screens and components |

Core/practice/profile modules are pure TypeScript with unit tests (Vitest). Only `audio`, `midi/midiIO`,
`lights/drivers` and `ui` touch browser APIs.

## Conventions

- Times in **beats** (quarter notes) inside charts/arrangements; **ms** (`performance.now()`) for live input.
- MIDI 60 = C4. Hands: 'L' / 'R'.
- No `any`. No new runtime dependencies beyond React.
- No copyrighted melodies, lyrics or signature parts are shipped. Built-in songs are chord charts;
  real parts come from the user's own MIDI imports and recorded snippets.

## UI

Single-page app, no router library: `Screen` union in `ui/services.ts`, state in `AppContext`.

- **Profiles** — pick/create (name + emoji avatar + colour), delete (confirm), export/import JSON.
- **Onboarding** (new profile) — connect piano (or use computer keyboard), keyboard size, lit keys yes/no,
  then straight into the first path step: "Play your first chord loop" within ~1 minute.
- **Home** — big "Continue" button; active songs (max 3, with stage + role); warm-up memory game; learning
  path progress ("you can now play N progressions"); days played this week; repertoire.
- **Practice** — on-screen keyboard with guide lights; current & next chord; wait / play-along; hands
  (L/R/both); auto tempo; guide level; style (default = song's own; remix is opt-in); live feedback
  (transition gaps, colour naming); end-of-session summary with encouragement, transition report,
  overnight effect, "Day 1 vs today" playback, switch suggestion.
- **Memory game** — listen → your turn → success/fail, lights optional ("ears only").
- **Colour lab** — loop the song's chords with backing; technique palette by level; safe/colour notes lit;
  detection names what you played.
- **Library** — built-in songs and progressions; import MIDI (pick tracks, title, preview levels);
  record a snippet (`library/RecordSnippetModal`: free or with a click, review key / tempo / metre /
  chords, half/double time, listen back as played or tidied up, save); add/remove active songs.
  Imports and snippets are practised alike: the level ladder, with the app playing what the level
  leaves out (heard only — never lit or scored).
- **Path** — the learning path with completed / next steps.
- **Settings** — MIDI input/output, keyboard range, lit-keys setup with channel probe wizard, volumes,
  session length, computer-keyboard help.
