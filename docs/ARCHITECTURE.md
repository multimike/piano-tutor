# Piano Tutor — architecture & design

A browser app (React + TypeScript + Vite) that connects to a digital piano over USB MIDI (Web MIDI,
Chrome/Edge), plays a recorded grand piano and synthesizes its own backing with Web Audio, can drive keyboards with lit keys, and stores
profiles locally on the computer (localStorage + IndexedDB, with JSON export/import as backup).

## Design principles (the "keep the spark" rules)

1. **Sound like music from minute one.** The app fills in what the learner can't play yet (drums, bass,
   the other hand). Level 1 of anything should already sound like a song.
2. **Quick wins with common progressions.** The Chord loops course starts with I–V–vi–IV in C (white
   keys) in whole notes, then changes ONE thing at a time: new rhythm on known chords, or new chords in a
   known rhythm — never both. Courses are the one place to learn; Jam and the Library are for playing freely.
3. **Recognisable songs.** A song's default arrangement is its own feel; remixes into other styles are
   opt-in. Imported MIDI parts and recorded snippets are simplified by *moving* detail to the app (level 1
   = the right-hand pattern, the app plays the left hand; level 2 adds the bass; level 3 = the full part),
   never replaced by a generic pattern.
4. **Measure what accompanists struggle with — and how it sounds.** Chord-change gap per transition
   (e.g. "G→Am 180 ms") and steadiness; then the sound itself: the pedal at each chord change (clean /
   blurred / dry), the touch against what the pattern asks for (a firm beat 1 in a waltz, even where even
   is the goal, the bass under the chords) and note lengths (held or short). Feedback is specific and never
   shaming, and the sound measures never gate a stage: not everyone has a pedal or a touch-sensitive keyboard.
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
| `core/keyboardFit.ts` | Keyboards under 61 keys (49, 37, custom): fit an arrangement or imported part onto the keys (octave folding, one note per key); a no-op on 61 keys and up |
| `core/patterns.ts` | Style library (22 styles, incl. the 5 sheet patterns; `STYLE_GROUPS`, `STYLE_LADDER`) + arrangement engine (chart × style → notes + steps; sheet voicing); each style's feel record (`styleFeel`, `feelLine`: accents, held / short, pedal advice) |
| `core/curriculum.ts` | Progressions (path tier `PROGRESSIONS` + `ALL_PROGRESSIONS`), built-in songs, learning path, `findSong` (incl. jam songs, `jamSong`, `jamBpm`) |
| `core/progressionLibrary.ts` | The 26 library-only progressions (`MORE_PROGRESSIONS`), `PROGRESSION_GROUPS`, `PROGRESSION_META` for all 36 (data) |
| `core/jams.ts` | Jam model (pure): combo validation, initial combo, recent jams, owned, start tempo, unknown chords, "Where next?", pattern / progression boards |
| `core/patternPicture.ts` | One bar of an arrangement as a static rhythm picture + spoken summary (PatternGrid) |
| `core/songIds.ts` | Song id families: `course-<lessonId>--<stepId>`, `jam-<progressionId>--<key>--<styleId>` |
| `core/colour.ts` | Colour techniques, chart transformations, played-chord feedback |
| `midi/midiIO.ts` | Web MIDI in/out, computer-keyboard & on-screen input, the sustain pedal (CC64 and the virtual pedal: Space / V / on-screen control) |
| `midi/midiFile.ts` | SMF parse/write, import a reference part, the 3-level ladder (`reduceReference`: learner's notes + `backingNotes` / `Step.backing` the app plays) |
| `midi/snippet.ts` | Recorded snippets: tempo, beat tracking, metre, pickup and quantising of a free take (`analyseSnippet`), then a `'recorded'` Song via the MIDI import pipeline (`snippetToSong`) |
| `midi/recorder.ts` | Session recording |
| `lights/guide.ts` | What to light (pure), adaptive fade |
| `lights/drivers.ts` | Lit-key MIDI driver, channel probe |
| `audio/audioEngine.ts` | Web Audio engine: piano, synth band, drums, backing scheduler, room reverb send; plays the rest of an imported part (`backingTimeline` part `'rest'`, wait-mode `step.backing`) |
| `audio/voices.ts` | Voice builders: the recorded piano voice (`sampledPianoVoice`), the oscillator piano (`pianoVoice`, its fallback and the "Classic synth" choice), bass, pad, singer, drums |
| `audio/pianoSamples.ts` | The recorded grand piano (Salamander Grand Piano V3, CC BY 3.0, via Tone.js; `public/samples/piano`, 30 MP3s A0–C8 every 3 semitones, 1.1 MB): sample table, onset detection, per-sample level table, velocity curves, loader |
| `audio/room.ts` | Synthesized stereo room impulse response (RT60 ≈ 1.2 s) for the reverb send |
| `practice/engine.ts` | Wait / play-along scoring engine (pure, time injected); feeds the sound tracker |
| `practice/touch.ts` | How it sounds (pure): pedal change classification, touch groups, note lengths, fixed-velocity detection (`SoundTracker`) |
| `practice/coach.ts` | Adaptive tempo, struggle, stages, overnight effect, switching; the "Pedal and touch" lines (`soundFeedback`) |
| `practice/memoryGame.ts` | Memory game generator + state machine |
| `practice/todaySession.ts` | Today's session (pure): the daily plan, minutes per session length, done detection, what is next |
| `profile/store.ts` | Profiles (localStorage), export/import; jam progress cap (`capJamProgress`, 60) |
| `profile/recordings.ts` | Recordings (IndexedDB) |
| `courses/` | Course content (data, one file per course in `content/`), the catalog, and pure models: level estimate, recommended start, recap schedule, tips, play checks, quiz generators (see `docs/COURSES.md`) |
| `ui/` | React screens and components |

### Sound

- **Piano**: a sampled grand piano — the Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), via
  Tone.js; license note in `public/samples/piano/LICENSE.txt`, credit on the Settings screen. 30 MP3s
  (A0–C8 every 3 semitones, one velocity layer, trimmed to 4–10 s without re-encoding), 1.1 MB in all,
  fetched from the app's own origin once when the audio graph is first built (the first gesture or
  sound) and then cached by the browser. Each key plays the nearest recording (±1 semitone) from its
  detected onset (the files start with ≈ 40 ms of encoder priming), so notes sound exactly when
  scheduled; a precomputed per-sample level table evens out the recordings, and soft notes are both
  quieter and darker (lowpass). Until a key's recording is decoded, if it fails to load, or where
  fetch / `decodeAudioData` are missing, that key plays the synthesised piano — which is also the
  "Classic synth" choice in Settings (`ProfileSettings.pianoSound`).
- **Room**: one ConvolverNode with a synthesized impulse response (no file), fed in parallel from the
  piano buses at -21 dB and the backing at -25 dB; the dry path is unchanged (no added latency).
- **Band**: bass, pad, singer, drums and click are synthesised (`voices.ts`).

Core/practice/profile modules are pure TypeScript with unit tests (Vitest). Only `audio`, `midi/midiIO`,
`lights/drivers` and `ui` touch browser APIs.

## Conventions

- Times in **beats** (quarter notes) inside charts/arrangements; **ms** (`performance.now()`) for live input.
- MIDI 60 = C4. Hands: 'L' / 'R'.
- No `any`. No new runtime dependencies beyond React.
- No copyrighted melodies, lyrics or signature parts are shipped. Built-in songs are chord charts,
  apart from the public-domain Christmas carols and Swedish Christmas songs, which also carry their tune
  (`core/carolTunes`, `core/julsangerTunes`) as a hummed singer track, and their public-domain words
  (`core/lyrics/*`: traditional, or every author / translator died in 1955 or earlier) as Practice's karaoke
  line, never sung by the app; real parts come from the user's own MIDI imports and recorded
  snippets.

## UI

Single-page app, no router library: `Screen` union in `ui/services.ts`, state in `AppContext`.

- **Profiles** — pick/create (name + emoji avatar + colour), delete (confirm), export/import JSON.
- **Onboarding** (new profile) — connect piano (or use computer keyboard), keyboard size, lit keys yes/no (yes →
  set up and checked on the spot: known model preset or channel search, so lit keys are on before the first loop;
  leaving forward while a preset's C E G is showing counts as "yes"),
  then "Have you played the piano before?": "Never" starts First Steps' first lesson; "A little" / "Yes"
  opens Courses (a quick Check skips what you know) or Jam.
- **Home** — one card at the top, **Today's session**: a short plan for the day (warm up → something new →
  your song → end on a high, scaled to the session length) as a checklist with Home's only primary button
  ("Start", then "Continue: <item>"); days played this week right under it; then, under "More to play",
  everything else: active songs (max 3, with stage + role), Jam, today's tip, your course (progress and
  the next lesson), what you can already play ("you can now play N progressions") and the repertoire. See "Today's session" below.
- **Practice** — on-screen keyboard with guide lights; current & next chord; wait / play-along; hands
  (L/R/both); auto tempo; guide level; style (default = song's own; remix is opt-in); one feel line and
  the live pedal indicator / virtual pedal; live feedback (transition gaps, colour naming);
  end-of-session summary with encouragement, "Pedal and touch", transition report, overnight effect,
  "Day 1 vs today" playback, switch suggestion.
- **Memory game** — listen → your turn → success/fail, lights optional ("ears only").
- **Colour lab** — loop the song's chords with backing; technique palette by level; safe/colour notes lit;
  detection names what you played.
- **Library** — built-in songs and progressions; import MIDI (pick tracks, title, preview levels);
  record a snippet (`library/RecordSnippetModal`: free or with a click, review key / tempo / metre /
  chords, half/double time, listen back as played or tidied up, save); add/remove active songs.
  Imports and snippets are practised alike: the level ladder, with the app playing what the level
  leaves out (heard only — never lit or scored).
- **Jam** — practise any chord progression (36: the 10 core ones + 26 library-only) with any pattern in
  any key. Pick chords, pattern and key; hear it; "Play it" opens Practice on the jam song id
  `jam-<progressionId>--<key>--<styleId>`. Recent jams and a progress board are derived from
  `songProgress` / `patternMastery` (no new Profile fields). See `docs/JAM.md`.
- **Courses** — see the Courses section below.
- **Settings** — MIDI input/output, keyboard range, lit-keys setup with channel probe wizard, volumes,
  session length, computer-keyboard help.

## Pedal and touch

How it sounds, beside which keys and when. Advice only: nothing here gates a stage, changes accuracy or
touches the lit keys.

- **One sustain path.** `MidiManager` keeps one pedal state: a real pedal's CC64 and the virtual pedal
  (`setVirtualSustain`: the on-screen `components/PedalControl`, and Space / V through
  `attachVirtualPedal`) feed it, and `onSustain` / `isSustainDown` serve the monitored sound (AppContext),
  the session recorder, the practice engine and lesson play checks alike. Space is the pedal only while
  no control has focus; the keys are attached only while a Pedal control is on screen (Practice, pedal
  lesson steps), and the pedal is released on key-up, window blur and unmount. The first real CC64 is
  remembered as `settings.pedalSeen` (optional, normalised).
- **Measured in the engine** (`practice/touch.SoundTracker`, both modes): every matched player note
  (velocity, hand, bar position, written length), every release, every pedal change and every chord change
  the learner played. `stop()` adds three OPTIONAL fields to `SessionStats` — `pedal` (per chord change:
  clean / blurred / dry, and which transitions blurred; only when the pedal was used), `touch` (mean,
  spread and count for accented vs other strikes and for left vs right hand; only with a touch-sensitive
  MIDI keyboard: never for computer / on-screen keys, fewer than 12 notes, or a keyboard that sends at
  most two velocity values) and `length` (held / short counts). Old sessions without them load unchanged.
- **Pedal rule.** Around a new chord — from 120 ms before its first note to 250 ms after its last — the
  pedal is up at some moment and goes down again within 600 ms of the last note: clean. Down through the
  whole window: blurred. Otherwise: dry.
- **What each pattern asks for.** Every style has a feel record (`StyleInfo.feel`): the bar positions
  that lean, held or short notes, pedal advice ('change' / 'light' / 'none') and, where it matters, a firm
  bass. Practice shows it as one line under the keyboard (`feelLine`), next to the pedal indicator.
- **Feedback.** The session summary's "Pedal and touch" block has at most two lines
  (`coach.soundFeedback`: a tip before praise; pedal, then touch, then length), and
  `coach.encouragement` praises touch only for what the style asks for.
- **Course.** "Pedal & Touch" (`courses/content/pedal-touch.ts`) teaches it with play rules
  (`PlaySpec.touch` / `pedal` / `length`, judged by `courses/playCheck`) and practice goals
  (`PracticeGoal.pedal` / `touch`); see `docs/COURSES.md`.

## Today's session

One plan instead of many doors (principle 7: short sessions that end on a success). `practice/todaySession`
builds it from the profile, pure and tested: **warm up** (Recap when cards are due, else the memory game on
the song played last; none for a brand-new learner) → **something new** (one thing: the next lesson of a
started course, else the recommended course's start — First Steps' first lesson on day one) → **your
song** (the Stretch active song, else the one played longest ago, else the latest jam; never the same song as
"new") → **end on a high** (the active or repertoire song
with the best accuracy, 0.85 or better; left out until there is one). `settings.sessionMinutes` sets the
minutes: 5 → new 3 + song 2; 10 → 2 + 3 + 3 + 2; longer sessions give the song the extra time.

Home stores the plan on the profile the first time it shows it that day (`Profile.today`, with its date;
optional, normalised in `profile/store`, part of export / import), so finishing an item ticks it instead of
reshuffling the plan; the next day a new one replaces it. "Done" is read from what the profile already
records (a session on that song today, a lesson finished or moved on today, no recap card due); the memory
game and a finished recap run have no such record, so their screens mark the item (`markTodayDone`). An item
whose song or lesson no longer exists is skipped. Where an item finishes — practice summary, lesson
completion, recap end, a won memory round — `components/TodayNext` adds one button, "Today's session: next —
<item> (N min)", or "That's today's session done." after the last one; every other exit stays. Only a
screen that is itself one of today's items shows it: a lesson or song started outside the plan ends with
its own buttons only. Practice's
"that's your time" nudge uses the item's minutes when the song was opened as a plan item. The plan only
suggests: no timers that cut anything off, no streaks, and it never touches the lit keys.

## Courses

Short, plain-English lessons for learning to accompany songs (First Steps, rhythm patterns, chord loops, pedal and
touch, theory, play by ear, colour, boogie-woogie, Christmas carols). A complete beginner can follow them with no music
reading and no MIDI piano (on-screen keys or the computer keyboard work everywhere).

- **Content is data.** `src/courses/content/<id>.ts` holds one `Course` (units → lessons → steps and
  recap cards; types in `courses/types.ts`). `courses/registry.ts` lists them in display order and builds
  the `CATALOG`. Ids are forever (an ids snapshot test guards them); `docs/COURSES.md` is the authoring guide.
- **Progress** lives on `Profile`: `lessons` (flat, by lesson id), `courses` (per-course meta: current
  lesson, placement, passed Checks) and `recap` (Leitner boxes). Store helpers do every write; nothing is
  written just by opening a screen.
- **Screens** (`Screen` names in `ui/services.ts`; the header's Courses item stays current on all of them):
  - `courses` — the estimated level (with its reasons), recap cards ready, a recommended course and all
    courses with fit / season chips and lesson progress. On arrival it schedules any missing recap cards.
  - `course` — header with the recommended start and why, units and lessons as a vertical journey (never
    locked), a unit Check or a lesson Quick check to skip what you know, and "Reset this course".
  - `lesson` — the lesson player (read, play, quiz and practice steps; memory and colour steps open
    those screens with a task banner and "Back to lesson").
  - `check` — a unit Check or a lesson's Quick check. `recap` — today's due cards.
- **Level only suggests.** It orders courses, sets fit chips, practice starting settings, the tip pool and
  offers to skip; skipping itself needs evidence (`knownIf`, a passed Check or Quick check).
- **Home** shows one "Today's tip" card (`courses/tipModel.todaysTip`: recap → First Steps for newcomers →
  pick up a course → carol season → freshen up a song or a technique tip), deterministic per day.
  Onboarding's last step and the first day's "Today's session" card also offer First Steps.
- **Lights.** Courses light only the keys to press now, steadily, and only in play and practice steps.
  Read, quiz, Home, Courses and Course screens light nothing; diagrams use the on-screen static colour layer.
- **Audio.** Lesson, Check, Recap, practice, memory and colour screens make sound, so every button that
  opens one calls `unlockAudio()` first (`ui/screens/courses/courseNav.needsAudio`).
