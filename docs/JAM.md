# Jam: chord progressions × patterns × keys

Jam lets a learner practise **any chord progression with any pattern in any key**. They pick three
things on the Jam screen (nav item 2): the chords (a progression), a pattern (a style) and a key. They
can hear the result, then play it in the normal Practice screen with the band, the coach and the lights.

The default jam is the loop and pattern from the learner's own G-major sheets: **The Pop Axis in G
(G – D – Em – C) with Broken over octaves**. The five sheet patterns are ordinary styles, so they work on
every progression and in every key. On the sheet chords they play exactly what the sheets show.

Jam ships chord charts and patterns only: no melodies, no lyrics and no song titles. A progression's
`heardIn` names a genre or an era, never a song.

## Where things live

| Module | Role |
|---|---|
| `core/progressionLibrary.ts` | `MORE_PROGRESSIONS` (26 library-only progressions, `order` 101–126), `PROGRESSION_GROUPS` (6 groups), `PROGRESSION_META` (group, level, `heardIn` and suggested patterns for all 36) |
| `core/curriculum.ts` | `ALL_PROGRESSIONS` and `findProgression` cover both tiers. Also `jamBpm`, `jamSong`, the `jam-` branch of `findSong`, and `allSongs`, which includes active and repertoire jams. It never imports `jams.ts`. |
| `core/patterns.ts` | The 5 sheet styles, `SHEET_STYLE_IDS`, `sheetVoicingApplies`, `STYLE_GROUPS` (6 groups, every style once) and `STYLE_LADDER` (22 styles, easiest first) |
| `core/jams.ts` | The jam model, which is pure. It covers combo validation and parsing, the first combo on the screen (`initialCombo`), recent jams, "owned", start tempo, unknown chords, "Where next?" suggestions, and the pattern and progression boards. |
| `core/patternPicture.ts` | One bar of an arrangement as a static rhythm picture plus a spoken summary (PatternGrid draws it) |
| `core/songIds.ts` | `jamSongId`, `parseJamSongId`, `isJamSongId` |
| `profile/store.ts` | `capJamProgress` (see below) |
| `ui/screens/JamScreen.tsx`, `ui/screens/jam/*`, `ui/components/PatternGrid.tsx` | The Jam screen, its pickers and the pattern picture |
| `courses/content/rhythm-patterns.ts` | The `rp-sheet` course unit: one lesson per sheet pattern |

## A jam is a song id

```
jam-<progressionId>--<key>--<styleId>       e.g. jam-pop-axis--G--broken-octave, jam-minor-sway--E--kick-bass
```

- **Key** is a canonical `KeyName` (`C Db D Eb E F Gb G Ab A Bb B`) and is case-sensitive. For a minor
  progression it is the **minor tonic**: `jam-minor-sway--E--…` is in E minor.
- `findSong(id)` builds the Song on demand with `jamSong`. Its title looks like "The Pop Axis in G · Broken
  over octaves", its chart has at least 16 bars in the style's metre, and `defaultStyleId` is the jam's
  style. `findSong` returns `undefined` and never throws for a malformed id, an unknown progression or
  style, or a key that is not canonical (`g`, `C#`, `H`).
- The Song's `notes` (Practice's "This song" text) start with the numerals and key. Progression
  descriptions name chords in C (or A minor), so in any other key the jam's own chords come next
  ("Your chords: G – D – Em – C.") and the description is labelled "Described in C major:".
- Because a jam is a song, everything Practice offers works unchanged: lights, coach, summary,
  recordings, memory game and colour. Each combination has its own `songProgress`, and a jam can be an
  active song or go into the repertoire. Picking a different pattern or key in Practice navigates to the
  sibling id and writes nothing to the profile.

### Ids are forever

Progression ids, style ids and the key spellings used in jam ids are stored in `songProgress`, sessions,
recordings, the repertoire and tips. **Never rename them, and no id may contain `--`** (the separator).
If a progression or style ever has to change its name, keep the id and change only the display name. If
an id really must go, map the old id to the new one when ids are parsed (an alias) instead of dropping
the stored progress. There is deliberately **no alias** today between `jam-<p>--<homeKey>--<style>` and
the built-in `prog-<p>` song: the two coexist with separate progress, which keeps Practice simple.

## Tempo: `jamBpm` never changes

A jam chart's tempo is `jamBpm(style) = round(lo + 0.6 × (hi − lo))` of the style's bpm range. For the
sheet styles that gives broken-octave 84, rocking 106, cascade 90, ballad-sync 84 and kick-bass 110.
`bestTempoFactor` and the coach's `tempoFactor` are stored *relative to this tempo*, so **`jamBpm` and
the styles' `bpmRange` must never change**. Changing either would rescale every saved jam. The coach
starts a new jam at 0.7× (`JAM_START_FACTOR`, equal to the coach's `START_TEMPO` and pinned by a test).

A jam counts as **owned** at ≥ 85% accuracy at ≥ 90% of `jamBpm`. Owning one opens "Where next?" in the
session summary, with up to three suggestions that each change one thing:
1. the next pattern on the style ladder;
2. new chords from the same group;
3. the same jam one key clockwise round the circle of fifths.

## Sheet voicing

The five sheet styles are `broken-octave` (sheet P3), `rocking` (P2), `cascade` (P1), `ballad-sync` (P4)
and `kick-bass` (P5). On the sheets' own chords they play the sheets' right-hand shapes instead of
voice-leading:

| Chord | Right hand (as written) |
|---|---|
| G | B3 D4 G4 |
| D | D4 F#4 A4 (root position) |
| Em | B3 E4 G4 |
| C | C4 E4 G4 |

**Trigger** (`sheetVoicingApplies(chart, styleId, opts)`): the voicing applies when all of these hold:
- the style is one of the five;
- **every** chord in the chart is exactly G, D, Em or C, with no slash bass;
- `simplify` is off;
- `sheetVoicing` is not `false`.

This covers the Pop Axis in G and the Sad Axis in G, plus one- and two-chord drills on those chords. In
sheet mode, `kick-bass` uses `lhLowest 43`, so the left hand plays G2 / D3 / E3 / C3 as written. The bass
stays in a fixed register rather than being voice-led. Everywhere else (other keys, other chords) the
normal voice-leading applies. `sheetVoicing: false` adds `noSheet` to the arrangement id, so the two
arrangements never share an id. The Jam screen and Practice show the chip "As written on your sheet"
exactly when the trigger holds.

## Library-only progressions

The 10 progressions in `PROGRESSIONS` drive the Learning path, the built-in `prog-*` songs and
`playableProgressions`. That tier is **unchanged**, and so are `LEARNING_PATH`, `BUILTIN_SONGS`,
`getProgression` and `curriculum.test.ts`. The 26 new progressions live in `MORE_PROGRESSIONS` and are
reached through Jam and the Library only. Adding them to the path would have changed path step ids,
built-in song ids and the path tests that pin learners' saved progress. Use `findProgression` or
`ALL_PROGRESSIONS` for either tier. `getProgression` stays path-only.

## Bounded storage: the jam progress cap

Every combination that is played gets its own `songProgress` entry, so `normalizeProfile` (load and
import) and `recordSession` apply `capJamProgress` (`MAX_JAM_PROGRESS = 60`). It works like this:
- entries that are not jams are never touched;
- jams that are active or in the repertoire are always kept;
- the remaining jams are kept newest first by `lastPracticed` (a missing date counts as oldest, and ties
  go by id).

Sessions and `memoryBest` of dropped jams are left alone. There are no new Profile fields and no storage
version bump.

## Lights guarantee

Lit keys (on screen and on the Casio LK-280, channel 4) show **only the keys to press now, steadily**.
They come only from the practice session (`keysToPressOnly`), which Jam reuses unchanged.
- The Jam screen, its pickers, PatternGrid, the Hear buttons, Home's JamCard, the Library's progression
  cards and "Where next?" never render lights. They never pass a guide frame and never use the "next"
  or "flash" layers.
- The Jam screen only calls `services.lights?.clear()` on mount and unmount, as Home and Library do.
- Fast 8th patterns (cascade or rocking up to 130 bpm) only change *which* keys are lit. kick-bass
  repeats a left-hand note: that is a release and a re-press, not a blink.

## Course unit and tips

- **`rp-sheet` "Pop piano patterns"** (the last unit of Rhythm & Accompaniment Patterns) has one lesson
  per sheet pattern, easiest first: `rp-broken-octave`, `rp-rocking`, `rp-cascade`, `rp-ballad-sync`,
  `rp-kick-bass`. Each lesson is the ladder in miniature, changing one thing at a time:
  1. read and hear the pattern on G – D – Em – C, with "Hear the right hand" on one chord;
  2. the pattern on **one chord** (G for four bars);
  3. the whole loop with the right hand;
  4. the left hand alone, where it has its own rhythm (ballad-sync, kick-bass);
  5. both hands with the band;
  6. a "Name that pattern" drill.

  `knownIf` is the pattern's mastery (0.8). A unit check names all five patterns by ear.
  `src/courses/content/rhythmSheet.test.ts` checks every claim in the copy against what the styles
  actually play.
- **Tips** (`courses/tipsLibrary.ts`) use the existing `practice` action with a jam id:
  - `jam-any-loop` (level 1, needs G D Em C) opens the default jam;
  - `sheet-new-chords` (broken-octave mastery ≥ 0.6) puts the pattern on the Minor Sway in E minor;
  - `sheet-new-key` (rocking mastery ≥ 0.6) takes Rocking 8ths to D.

## How to add a progression

1. **Data:** append a `Progression` to `MORE_PROGRESSIONS` in `core/progressionLibrary.ts`. Use a new
   kebab-case id with no `--` (forever) and the next `order` (127, …). Write the numerals in the
   progression's mode, without accidental prefixes in minor (`VII`, `VI` are the natural-minor degrees),
   and add `barsPerChord` only when it is not 1. Write the `name`, the `feel` words and a description of
   60–260 characters that names the chords in C or A minor. Never name a song.
2. **Meta:** add `PROGRESSION_META[id]` with these fields:
   - `group`: one of the 6;
   - `level`, following the floors: any 7th → ≥ 3, m7b5/dim → ≥ 4, more than 4 slots → ≥ 2, and level 1
     means major/minor triads only in ≤ 4 slots;
   - `heardIn`: a genre or era, ≤ 60 characters;
   - `suggested`: 1–3 existing style ids, best first.
3. **Tests:** `npx vitest run src/core/progressionLibrary.test.ts src/core/jamSongs.test.ts`. They check
   the ids, orders, level floors and duplicate loops, and run the full matrix (every progression × 12
   keys × every style arranges, with both hands playing and no crossed hands). Update the count
   assertions (26 library, 36 in all, the group sizes) on purpose. Check the chords by printing the
   progression in a few keys.

## How to add a pattern (style)

1. **DEFS:** append a `StyleDef` to `DEFS` in `core/patterns.ts`. Give it a new kebab-case id with no
   `--` (forever), plus a name, a description that says what each hand does, a `difficulty`, a
   `beatsPerBar`, `swing`, a `newSkill`, a `bpmRange` (never change it later: `jamBpm` depends on it),
   `drums` and `singerFriendly`. Then add the cells. Use the existing RH selectors (`'all'`, `'top'`,
   `'bottom'`, `'middle'`, `'upper'`, `'second'`, an index, …) and LH selectors.
2. **Group:** add the id to exactly one `STYLE_GROUPS` entry. The pickers, Practice's pattern list and the
   integrity test all read the groups.
3. **Ladder:** insert it into `STYLE_LADDER` so that the difficulties stay non-decreasing. The ladder
   drives "Where next?" and the pattern board.
4. **Tests:** update the `REQUIRED` list and the counts, the documented difficulties and the ladder in
   `core/patterns.test.ts`. The shared loops then check that the hands never share a key, that chord
   changes fall on the bar and that `simplify` works. Also run `progressionLibrary.test.ts` (the full
   matrix). A pattern from new sheet music that should play the sheet's own shapes also goes in
   `SHEET_STYLES` and gets pinned bar by bar in `core/sheetVoicing.test.ts`.
5. **Optional:** a course lesson in `rhythm-patterns.ts` (then record the ids:
   `UPDATE_IDS_SNAPSHOT=1 npx vitest run src/courses/ids.test.ts`), and a mention in some
   progressions' `suggested`.
