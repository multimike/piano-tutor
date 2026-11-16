# Integration notes for UI code (from the core module builders)

Read the module source/JSDoc for details; these are the gotchas.

## Theory / patterns
- Inversions are slash chords: identifyChord([64,67,72]) → C/E. Use `chordsEqualIgnoringBass` when only root+quality matter.
- `getStyle` throws on unknown ids — use `hasStyle(id)`. `'reference'` is not a style: imported songs and recorded snippets (`isImported`) use `reduceReference(song, level)` (midi/midiFile, levels 1–3; old level 4 → 3 via `asRefLevel`) instead of `arrange`. Its `backingNotes` / `Step.backing` are played by the app, never lit or scored.
- 'waltz' re-times charts to 3/4: arrangement.chart (not song.chart) is the truth for chordIndex/beats.
- 'gospel' plays a passing dim7 on the last beat of each chord (RH notes ≠ chart chord on that step).
- A song's mode comes from song.chart.mode (minor progressions use key 'A'/'D' with mode 'minor').
- Pass the mode wherever a key is passed: `describePlayed(expected, played, key, previous, mode)` and `identifyChord(midis, hint, key, mode)` (default 'major'). Without it a Bb in D minor is named A#.
- 'ballad-push' anticipates: the step on the and-of-4 before a chord change holds the NEXT chord's RH notes (chordIndex = next, isChordChange = true); the next downbeat has no RH notes (the push is tied over). `buildSteps(notes, chart, tol, anticipations?)` takes an optional 4th argument.
- `arrange(chart, style, { lhLowest })`: the default lowest LH note is 36 (C2, a 61-key keyboard).

## Practice engine (practice/engine.ts)
- `start(now)` = beat 0 due NOW. The UI runs the count-in (audio backing has its own count-in: start the engine when backing beat 0 arrives — use `backing.beatToPerfMs(0)` / `onBeat`).
- Wait mode: steps without player notes for the chosen hands auto-complete silently; if the app plays the other hand, schedule those beats itself (e.g. play `accompanimentNotes` of skipped steps spread by their beat offsets) or use playalong.
- Current/next chord: `arrangement.steps[state.stepIndex].chordIndex`.
- 'chordChange' events carry `transition` (e.g. "G→Am") and fire after 'stepComplete' when a gap was measured.
- `beatToMs` uses session beats (loop pass × loopLengthBeats + beat).
- Events from start()/setTempoFactor are delivered on the next input()/tick().
- `engine.bpm()` = chart bpm × tempoFactor clamped with `safeBpm` (audio/tempoMap, MIN_BPM 20 – MAX_BPM 400), the same clamp the audio engine applies. Anything that times visuals against audio (e.g. a listen preview's msPerBeat) must clamp the same way.
- Chord changes are judged for the player's hands: use `playerChordChanges(arrangement, hands)` (and helpers.guideView in practice) rather than `step.isChordChange`, which describes both hands. lights/guide computeGuide still reads `step.isChordChange`; screens that light a single hand of waltz/reggae need the same treatment.
- Wait mode backing: on each completed step the session calls `audio.playStepAccompaniment(step, hands, bpm, styleId, arrangement.chart.beatsPerBar)` (pass the ARRANGEMENT's bar length: 'waltz' re-times charts, imports may be 3/4 or 6/8) and keeps a soft pad on the current chord with `playPad` (rests after 20 s without notes, wakes on the next note). With hands 'both' only the groove hit plays (no bass); 'Listen first' plays only the learner's part.
- Session recordings follow the sustain pedal: call `recorder.sustain(midi.isSustainDown(), now)` before `recorder.start(now)` and forward `midi.onSustain(down => recorder.sustain(down, performance.now()))` while recording.

## Coach / memory game
- Struggle (`assessStruggle`) is fed one accuracy per **chord loop** (one pass of the chord cycle, e.g. 4 bars), not per pass of a whole arrangement, so the coach can react within a few minutes. Keep the last ~6 loops. Other screens assessing struggle should use the same unit.
- MemoryState has `level` (next new round) and `roundLevel` (the round on screen — a retry after a level-down keeps the old level). `audio.stopPhrases()` stops only playNotes/playRecording phrases (live monitored notes and backings keep sounding); `stopAll()` stops everything.
- `applySession(progress, summary, previousAccuracies?)` — pass previous accuracies of this song for good guide fading (store.recordSession does this).
- `isMeaningfulSession(stats)` (about one full loop: ≥ 8 chords and ≥ 20 s) gates everything that rewards a session: only a meaningful session changes mastery (store.recordSession), finishes a learning-path step, or offers "Add to my active songs". A short try still counts as a day played and is saved, and the summary explains kindly what is missing.
- Summary "Next time" tempo compares `progressAfter.tempoFactor` with `progressBefore.tempoFactor` (the saved tempo), not with this session's tempo (a slow try isn't a step back). `overnightEffect(progress, today?)` takes the session day explicitly.
- MemoryGame: call `game.tick(performance.now())` every ~100 ms during 'yourTurn'. Round notes are in beats at `round.bpm` — play with `audio.playNotes(round.notes, round.bpm)`.

## MIDI / lights
- `NoteInput.inputId` is set for source 'midi' (the MIDI input port id) — match against `midiStatus.inputs` to name the device heard.
- `refreshMidi()` in AppContext re-requests access, re-scans ports and updates `midiStatus` (the header pill follows).
- MidiManager(nav?) — real navigator by default. Computer keyboard uses physical key positions (e.code): A W S E D F T G Y H U J K O L P ; and Z/X = octave down/up. Text inputs block it.
- `importSongFromMidi` throws `Error('No notes found in the selected MIDI tracks')` — catch & show. `parseMidiFile(...).tracks` are per-channel entries; pass indexes as `tracks`.
- Light driver ignores render while disabled. Drivers: MidiChannelLightDriver; `probeChannel(midi, outputId, channel)` (steady until stopped, ~10 s safety net) and `holdChord` (temporary driver for test chords) for the lit-keys checks; `ui/screens/settings/lightChecks.ts` (useChannelProbe, useHeldChord) is shared by the Settings wizard and onboarding and turns everything off on answer/unmount/unplug/page hide; turn-offs dropped while the keyboard is unplugged are kept (`rememberDroppedOffs`) and sent by AppContext on the next device change (`resendDroppedOffs`, before resync). The first light after mounting waits one macrotask so StrictMode's double mount sends it once.
- computeGuide returns empty colour/safe/flash — screens fill them (flash after wrong note, safe/colour in colour lab via core/colour colourMap).
- `fitFrameToRange(frame, lo, hi)` exists in lights/guide for small keyboards.
- `MidiStatus.pending` is true while the MIDI permission prompt is open (the header pill says it is waiting; don't call it unsupported). `MidiManager.send` returns true when delivered. Light drivers take `LightMidiOut` (`{ send(bytes, outputId?): boolean | void }`); MidiChannelLightDriver has `resync()` (after access arrives) and `release()`.
- midiFile: `ParsedMidi.timeSignature` is the main meter (covering most of the song); `timeSignatures` and `pickupBeats` are optional extras. `importSongFromMidi` may shift notes so bar 1 starts on a real downbeat; song.notes then mentions the pickup and which named parts were used for hands.
- Onboarding "yes, it lights up" stores `settings.lights.outputId` with `enabled = false`; Settings finishes the setup.

## Audio
- `settings.backingVolume` drives `audio.setBackingVolume()` (AppContext applies it); the master gain stays at its default so the notes the app plays back to you don't follow the backing slider.
- `audio.resume()` must be called from a user gesture (AppContext.unlockAudio()). The engine also arms a one-time capture-phase pointerdown/keydown/touchend unlock itself whenever its context is created suspended, and drops monitored notes while suspended (instead of queueing them).
- playNotes/playRecording schedule through a lookahead timer (audio/phraseScheduler): with a fake AudioContext only notes within ~0.25 s of 'now' become voices immediately — tests must advance the audio clock and timers. One-shot sounds are dropped while suspended only when `navigator.userActivation.isActive === false`.
- Every tempo goes through `safeBpm` (audio/tempoMap; MIN_BPM 20, MAX_BPM 400).
- Extra: `playPad(pitchClasses, durSec)`, `setBackingVolume(v)`. Without AudioContext everything is silent but timing callbacks still work.
- `settings.pianoSound` (`'recorded'` default when absent | `'synth'`) drives `audio.setPianoSound()` (AppContext applies it). The recorded piano's samples (`public/samples/piano`, 1.1 MB) load when the engine first builds its audio graph — never in the constructor — and only while 'recorded' is chosen; `audio.pianoSampleStatus()` / `onPianoSampleStatus(cb)` ('idle' | 'loading' | 'ready' | 'partial' | 'failed') feed the Settings line. Any key whose recording isn't decoded plays the synth piano, so nothing waits for the download.
- Tests: the fake AudioContexts have no `decodeAudioData`, so the engine plays the synth piano there (loading is a no-op, status 'failed'). To test the recorded voice, pass `new AudioEngine({ pianoSamples: bank })` with buffers added through `bank.set(sampleMidi, buffer)` (onset detected from the buffer). Sampled notes are one AudioBufferSourceNode → lowpass → end-fade gain → out gain, started at `(when, onset)`.
- The room reverb (`room.ts`) is a ConvolverNode send in parallel with the dry mix; without `createConvolver` the engine plays dry.
- setBpm applies at the scheduling horizon (~0.12 s).

## Profiles
- Profiles from the store are shared snapshots — never mutate; use store helpers/`update`.
- add/setActiveSongs throw with a friendly message ('up to 3 active songs') — show err.message.
- `findSong(id, profile)` resolves built-ins (progressions, Someone You Loved, the Christmas carols `carol-*`, the Swedish Christmas songs `jul-*`), imports, `path-<stepId>` songs and `course-<lessonId>--<stepId>` course lesson songs (courses/songs `courseSong`; a step charted from a song resolves built-ins, then this profile's imports; anything unknown → undefined, never a throw). `allSongs(profile)` excludes path and course songs.
- Exercise songs — `path-<stepId>` and `course-<lessonId>--<stepId>` (core/songIds: `isPathSongId`, `isCourseSongId`, `isExerciseSongId`, `courseSongId`, `parseCourseSongId`) — never take an active-song slot: the store drops them from activeSongIds on load, and add/setActiveSongs ignore them (homeModel `activeSongIds(profile)` filters too). Their sessions and songProgress are stored under that id like any song.
- Course progress lives on Profile in three fields (content lives in src/courses; the store never imports the catalog, so ids it doesn't know are kept and the models ignore them):
  - `lessons`: lessonId → `{done, score (best, 2 dp), attempts, via?: 'check' | 'screen'}` (flat; lesson ids are globally unique). Max 2000.
  - `courses`: courseId → `{startedAt, lastActive, placement?, checks: {unitId → {passed, score}}, current?: {lessonId, stepId, results, screen?}}`. Max 100 courses, 50 checks, 50 results.
  - `recap`: `${lessonId}:${cardId}` → `{box 1–5, due, lapses, reviews, lastSeen?}` (maths in courses/recap). Max 2000.
  - All dates are local 'YYYY-MM-DD' (`useToday()` in the UI; `localDate(new Date())`). Loading is lenient (bad entries dropped, values clamped) and idempotent; import only requires the three to be objects when present. Backups need no change.
- Course helpers on ProfileStore. Each takes `today` and throws `Error('Invalid date')` for anything but 'YYYY-MM-DD'; each makes one write, or none (no notification) when nothing changes:
  - `startCourse(id, courseId, today)`: creates the entry or sets lastActive.
  - `setCoursePlacement(id, courseId, lessonId | null, today)`.
  - `saveLessonStep(id, courseId, lessonId, stepId, today, result?)`: one lesson in progress per course; results keep the best score; `result.screen` marks on-screen passing; switching lesson replaces `current`. Safe to call repeatedly (no write when unchanged) — but never call it on mount.
  - `completeLesson(id, courseId, lessonId, score, today, cardKeys, opts?)`: attempts + 1 and best score; `{via: 'check'}` never overwrites an existing record (attempts 0); clears `current` for that lesson; schedules only cards not yet scheduled (box 1, or 2 for via 'check'; `opts.box` overrides).
  - `passUnitCheck(id, courseId, unitId, score, today, lessons, placement)`: lessons without a record → done via 'check'; their missing cards → box 2; sets checks[unitId] and the placement (null clears); clears `current` when it is one of those lessons.
  - `answerRecap(id, cardKey, correct, today)` (no-op for an unscheduled key), `scheduleCards(id, keys, today, box = 2)` (only missing keys; use with courses/model `missingCardKeys` for reconciliation), `resetCourse(id, courseId, lessonIds, cardKeys)`.
- Backups: use `exportProfileBackup(profiles, recordings, id)` / `importProfileBackup` (profile/backup) everywhere — they include the recordings; `recordingsIncluded` false means they couldn't be read.
- `profiles.persistent` false = changes aren't reaching storage. AppContext toasts once (app-wide) when it flips from true to false; the Profiles screen shows the details and offers export. Cross-tab changes arrive through the store's own 'storage' listener (subscribers are notified).
- AppContext sweeps recordings of deleted profiles once at startup (only when `persistent && !recoveredFromCorruption`, i.e. the profile list is complete); the Profiles screen does it again when opened.

## Jam (see docs/JAM.md)

- A jam is a song id `jam-<progressionId>--<key>--<styleId>` (`core/songIds.ts`); resolve it with `findSong`, never by building it by hand. `findSong` never throws; `jamSong` does.
- `curriculum.ts` must never import `jams.ts` (jams imports curriculum). UI code reads jam helpers (`initialCombo`, `recentJams`, `nextJamSuggestions`, `patternPicture`, …) from `core/jams.ts` and `core/patternPicture.ts`.
- Browsing Jam writes nothing to the profile; only a played session does (through the usual `recordSession`, which also caps jam progress at 60 entries).
- Jam, the pickers, PatternGrid, HearButton previews, JamCard, ProgressionCard and WhereNext never call `services.lights.render`. Jam calls `services.lights?.clear()` on mount and unmount; all lit keys come from `usePracticeSession` (keys to press now, steady).
- In Practice a jam's pattern and key are fixed by its id: swapping either navigates to the sibling id, and `progress.styleId` is never written for a jam.
