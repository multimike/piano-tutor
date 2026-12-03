# Writing courses

Courses are data. Each course is one file in `src/courses/content/<course-id>.ts` that exports a
`Course` (the types are in `src/courses/types.ts`). `src/courses/registry.ts` lists the courses; the
array order is the order learners see. Everything else (the lesson player, recap, tips, the course
screens) reads that data.

Content files import only `../types`, and only as types. Small local helper functions are fine.

## The hard rules

- **Lit keys show only what to press now, and they stay steady.** Content cannot ask for anything else:
  diagrams use the static on-screen colour layer and never reach the piano's lights; only play and
  practice steps light keys.
- **Plain English for complete beginners.** No music reading is needed in First Steps. At Level 1, never
  write octave note names such as `C4` or `F#3` in anything a learner reads. Say "middle C" or "the G
  just below middle C" instead. Chord names such as `G7`, `C6` and `C9` are fine.
- **Everything works without a piano.** Every task must be possible on the on-screen keys or the
  computer keyboard (A S D F G H J K, with Z and X to change octave). Practice goals that ask for a mode or
  tempo are waived without MIDI, and a both-hands step falls back to the right hand, so the right hand must
  always have notes. The pedal has a virtual twin (hold Space or V, or the on-screen Pedal control), so
  pedal tasks are checked without a pedal too. Touch needs a touch-sensitive piano: without velocity a
  touch rule or goal is waived (any touch passes), so a play task with a touch rule must carry a "Hear it"
  sound that teaches the touch.
- **Christmas content is public-domain carols only, as chord charts.** Course text never quotes a tune or
  lyrics. A carol's tune (core/carolTunes) is hummed when it is practised from the Library, and its
  public-domain words (core/lyrics/carolLyrics) run along on screen as Practice's karaoke line.
  The same goes for the Swedish Christmas songs (core/julsanger, ids `jul-*`), which are Library songs only.

## Ids are forever

Saved progress is keyed by ids: lesson records by lesson id, recap cards by `lessonId:cardId`, the
in-progress step by step id, and unit Checks by unit id. Once an id has shipped:

- never rename or reuse it;
- to remove something, delete it from the content and add it to `RETIRED_IDS` in `registry.ts`
  (`'lesson:<id>'`, `'unit:<id>'`, `'course:<id>'`, `'card:<lessonId>:<cardId>'` or
  `'step:<lessonId>:<stepId>'`);
- moving a lesson to another unit or course is safe, because lesson records are flat.

Id format:

| Thing | Rule | Example |
|---|---|---|
| Course | kebab-case | `first-steps` |
| Unit, lesson | kebab-case, globally unique, with the course prefix | `fs-chords`, `fs-c-chord` |
| Step | kebab-case, unique in its lesson; `r1 p1 q1 d1 pr1 m1 c1` by kind, in order | `p2` |
| Recap card, check item | kebab-case, unique in its lesson or check; descriptive | `play-c` |

No id may contain `--` (course song ids are `course-<lessonId>--<stepId>`).

Prefixes: First Steps `fs-`, Rhythm `rp-`, Pedal & Touch `pt-`, Theory `th-`, Play by Ear `ear-`, Colour `cc-`,
Boogie-Woogie `bw-`, Christmas Carols `xm-`. A new course picks its own and adds it to `COURSE_PREFIX` in
`src/courses/content.test.ts`.

## Levels

Every lesson has a level: 1 Beginner, 2 Improver, 3 Advanced. Levels must not go down inside a unit
(a later unit may start lower again). A `forBeginners` course is all Level 1.

The level never skips lessons on its own. It orders courses, picks practice starting settings and tips,
and offers Quick checks. Lessons are only marked done by playing them, by a passed unit Check or by a
passed Quick check.

## Lessons

A lesson has 2–15 `minutes`, a one-line `summary`, at least two steps (at least one that is not a read
step) and 1–3 recap cards.

Optional fields:

- `knownIf`: the lesson is "probably known" when **all** listed conditions hold (chords known, style
  mastery, other lessons done). Probably-known lessons are skipped by the
  recommended start and offered a Quick check.
- `helpfulFirst`: lesson ids that help first. It is a soft pointer shown as a link, never a lock. The ids
  must exist. On the Courses screen, a course whose starting lesson points to lessons not done yet (nor
  probably known) says "Best after <that course>" instead of "Good fit".
- `song`: a built-in song the lesson teaches (carols). The completion panel offers "Add to my songs".

### Step kinds

| Kind | What it is | Notes |
|---|---|---|
| `read` | 1–3 paragraphs (≤ 400 characters each) | Optional `diagram`, `picture` (a drawn picture: `'finger-numbers'` shows both hands with fingers numbered 1–5), `sound` ("Hear it"), `refs` (extra sound buttons), `chords` (chord chips; this is also how a lesson *teaches* a chord). No lights. |
| `play` | One task on the keys | See targets below. Optional `touch`, `pedal` or `length`: how it should sound (see "How it sounds"). |
| `quiz` | `fixed` (one question) or `drill` (generated questions) | Drill: `1 ≤ pass ≤ count ≤ 10`. No lights. |
| `practice` | A compact play-along with the band | `chart`, `styleId`, `hands`, `goal` (may include a `pedal` or `touch` goal); optional `simplify`, `lhSimple`. |
| `memory` | Opens the memory game | `goal.roundsWon` 1–5, `startLevel` 1–5, `byEar` turns the Listen-phase lights off. |
| `colour` | Opens the Colour lab | `technique` id, `goal.tries` 1–5. The technique must be detectable on the chart. |
| `intro` | The introduction page of a loop or a song (Chord loops, carols) | `mood`, 1–2 short paragraphs, `chords` (2–8 chips: tap to hear the chord and see its keys; they count as taught), `chart`, `rhythms` (1–4, each `{ styleId, note }` with a ▶ preview); optional `numerals`, `heardIn` (≤ 6 famous songs, title and artist only — check every one against chord sheets), `story` (one sentence). Nothing to answer; no lights. |
| `band` | Play it with the band at your level | `song` (a built-in song), optional `styles` (rhythms to pick from). Opens the full Practice screen at the chosen level with a "Back to lesson" banner; done after one meaningful session at 70% or better, at any level. |

Any step can be `optional` (a stretch step): skipping it does not lower the lesson score.

### Play targets

| Target | Meaning |
|---|---|
| `any` | Any key. |
| `zone` | Any key strictly `below` or `above` a note (exactly one of them). |
| `note` | One note. `octave: 'exact'` needs that key; otherwise any octave. |
| `pitch` | Any key of a letter, e.g. "any C"; `distinct: n` needs n different keys. |
| `chord` | A chord built in any order, one key at a time is fine. `inversion` asks for a bass note; never combine it with a slash chord. |
| `interval` | Play `from` + `semitones`. |
| `keys` | All of these notes, any order (≥ 2). |
| `sequence` | Items in order (≥ 2): `{note}`, `{notes}` (a group) or `{chord}`. |

`show` is `'lit'` (lit from the start), `'hint'` (the default: hints after misses, then the answer lights)
or `'none'` (a test; "Show me" still works). Write `show: 'hint'` explicitly whenever you give `hints`.
`feedback: 'higher-lower'` answers "Higher"/"Lower" for single-note targets. The computer keyboard is
always judged by letter, so exact-octave targets still work there.

Every chord a play target asks for must be taught first: in a read step's `chords` in the same lesson,
as a play target in an earlier lesson of the same course, anywhere in First Steps, or in a `helpfulFirst`
lesson. Unit Checks may use any chord their unit teaches.

### Charts

- `{ from: 'numerals', numerals: ['I','V','vi','IV'], key: 'C' }`: Roman numerals in a key.
- `{ from: 'bars', bars: 'C | F G | Am:3 G:1 | %', key: 'C', beatsPerBar: 4 }`: bar text. Untimed chords
  share a bar evenly; give `:beats` when they don't divide it. `%` repeats the previous bar.
- `{ from: 'song', songId: 'prog-pop-axis' }`: a built-in song's chart.

Short charts loop to at least 8 bars. The default tempo is a quarter of the way into the style's range.
Each practice step must fit inside the lesson's `minutes` at the starting tempo.

### Pattern lessons (Rhythm & Accompaniment Patterns)

Each `rp-` lesson teaches one style (`styleId` from `core/patterns.ts`), and its copy must describe what
that style's cells actually play. The units are `rp-long`, `rp-break`, `rp-pop`, `rp-feels` and
`rp-sheet`. `rp-sheet` ("Pop piano patterns") holds the five patterns from the learner's G-major sheets
(`broken-octave`, `rocking`, `cascade`, `ballad-sync`, `kick-bass`), all on G – D – E minor – C. It
follows the "ladder in miniature" template and changes one thing at a time:

1. `r1`: read, with the chord chips, a "Hear it" groove and a "Hear the right hand" on one chord;
2. `pr1`: the pattern on **one chord** (`'G | % | % | %'`), one hand, Wait for me;
3. `pr2`: the whole loop, right hand;
4. a left-hand step, only where the left hand has its own rhythm;
5. both hands with the band, in Play along;
6. `d1`: a "Name that pattern" drill.

The recap is a style drill plus one fixed quiz whose question names the pattern, and `knownIf` is the
style's mastery. On these chords the engine plays the sheets' own right-hand shapes
(`sheetVoicingApplies`), so the lit keys match the sheet. `src/courses/content/rhythmSheet.test.ts`
checks the unit's copy against the real arrangements. See `docs/JAM.md` for Jam, where the same
patterns go on any progression in any key.

### How it sounds: touch, pedal and length (Pedal & Touch)

A play task may add ONE of `pedal` / `length`, and (with or without it) `touch`. The right keys always
come first. A try with the right keys that misses the sound rule is a **retry**, never a miss: a friendly
line, and the item or the task starts again. Sound rules never light a key; while one is being judged
(holding, ringing, waiting for the pedal) nothing is lit at all.

| Rule | Passes when | Without a piano |
|---|---|---|
| `touch: { kind: 'louder' }` | Sequence: the last item's mean velocity is ≥ 15 above the first's (soft, then loud). | Waived. |
| `touch: { kind: 'even' }` | The loudest and softest item (or note, for a single item) are ≤ 12 apart. | Waived. |
| `touch: { kind: 'lean', every: n }` | Sequence: items 1, 1 + n, … (n = 2–4) average ≥ 10 above the others. `every: 3` = firm-light-light; `every: 2` with a bass note then a chord = bass under, chords over. | Waived. |
| `pedal: { kind: 'ring' }` | Pedal down, the target (not a sequence), every key up while the pedal stays down, then the pedal up. | Virtual pedal. |
| `pedal: { kind: 'change' }` | A sequence of ≥ 2 chords: the first sounds under the pedal; each later one gets a **clean** pedal change. | Virtual pedal. |
| `length: { kind: 'held', ms }` | The key that completes the item stays down ≥ `ms` (500–5000). | Any keys. |
| `length: { kind: 'short', ms }` | Every key of the item is let go within `ms` (150–1000) of being pressed. | Any keys. |

- **Waived touch** = the notes came from the computer keyboard or the on-screen keys, or four or more
  notes all had the same velocity (a keyboard that sends one fixed strength). The step says so, any touch
  passes, and the lesson is recorded like the other no-piano waivers. So every task with a `touch` rule
  needs a `sound` that shows the touch ("Hear it"); sound parts take a `velocity` (1–127) for that, and a
  `chords` part takes `blur: true` to let the chords ring into each other (a pedal held straight through).
- **Clean / blurred / dry** is the rule of `practice/touch.ts` (`classifyPedalChange`), the same one
  Practice reports: around the new chord (from 120 ms before its first note to 250 ms after its last) the
  pedal is up at some moment, and it goes down again within 600 ms of the chord's last note → clean. Down
  through that whole window → blurred. Anything else (never pressed, or not pressed again) → dry.

### Practice goals

`accuracy` 0.5–0.95; optional `mode` (`'wait'` = "Wait for me", `'playalong'` = "Play along"),
`minTempo` 0.5–1, `minGuideLevel` 0–4 and `loops`. Mode and tempo are waived without a piano connected.

Two optional goals are about how it sounds:

- `pedal: { clean: 0.5–1 }` — at least that share of the pedal changes clean (at least 3 changes), or
  `pedal: 'dry'` — no pedalled change at all. Always judged: the virtual pedal counts.
- `touch: 'lean'` (the style's accented beats average ≥ 6 above the others; the step's hands must play both
  kinds of beat), `'bass'` (the left hand averages ≥ 4 above the right; a both-hands step) or `'even'`
  (spread ≤ 10; a style whose feel has no accents). Waived whenever the session has no touch to judge —
  no piano, a fixed-velocity keyboard, or too few strikes — exactly like mode and tempo without MIDI.

A practice step with a pedal or touch goal shows the style's feel line; one that uses the pedal shows the
Pedal control.

## Recap cards, Quick checks and unit Checks

A lesson's recap cards are spaced-repetition cards (box 1 → 1 day, then 3, 7, 16 and 35 days) and also its
Quick check. A card is a fixed quiz, one generated drill question, or a play task.

Recap cards must stand alone: they appear days later, mixed with other lessons. Never write " here",
"this one" or "the same" in them, and never use `show: 'lit'` in a recap card or a Check item.

A unit `check` has an `intro`, 2–6 items (same shape as recap cards) and `pass` (default 0.8). Passing
marks the unit's lessons done ("tested out") and places the learner at the next unit.

## Tips

`src/courses/tipsLibrary.ts` holds the technique tips for Home's "Today's tip". Each has a level, a title
(≤ 40 characters) and a text (≤ 160), and optionally an action, a season and `requires`. Action labels
never start with "Continue" and never match `/Play .* again/`, so they can't collide with Home's buttons.
Actions must point at existing courses, lessons and songs.

## The tests

- `src/courses/content.test.ts` validates every registered course and the template against every rule
  above, including parsing every note, chord and numeral, building every chart and arrangement, playing
  every sound, generating every drill, and checking play ranges, diagrams and wording. Each failure lists
  the exact path, e.g. `first-steps › fs-c-chord › p2: hints need show 'hint'`.
  It also plays every play task on the on-screen keys the way its rule asks (pedal down first, a held
  chord held, a short one tapped, the pedal changed with each chord) and fails if that takes a single miss
  or retry — so every task, sound rules included, stays doable without a MIDI piano. Pedal and touch
  goals must be something the step's own arrangement can show.
- `src/courses/ids.test.ts` compares the catalog with `src/courses/ids.snapshot.json`. Every saved id must
  still exist or be retired, every new id must be recorded, and the lesson count per course must match.
  After adding content on purpose, record it once with
  `UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts`. Update mode only adds ids (saved and
  retired ids stay in the snapshot for good) and refuses to write while a saved id is neither in the
  catalog nor in `RETIRED_IDS` — so a rename can't be "fixed" by regenerating the snapshot.

## How to add a course

1. Copy `src/courses/content/_template.ts` to `src/courses/content/<course-id>.ts` and rename the export.
2. Add its prefix to `COURSE_PREFIX` in `content.test.ts`.
3. Import it in `registry.ts` and add it to `COURSES`.
4. Run `npx vitest run src/courses` and fix what it reports.
5. Record the ids: `UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts`.

## How to add a step kind

1. Add the interface to `src/courses/types.ts` and to the `Step` union (and `SongStep` if it plays a song).
2. Add its view to the exhaustive `STEP_VIEWS` map in `src/ui/screens/lesson/stepViews.tsx`. TypeScript
   reports the missing entry.
3. Handle it wherever a `never` check stops the build: lesson scoring (`model.ts`), song resolution
   (`songs.ts`) and the validator (`content.test.ts`).
4. Add its rules to `content.test.ts` and a line to the step-kind table above.
