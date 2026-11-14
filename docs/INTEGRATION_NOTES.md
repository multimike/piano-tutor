# Integration notes for UI code (from the core module builders)

Read the module source/JSDoc for details; these are the gotchas.

## Theory / patterns
- Inversions are slash chords: identifyChord([64,67,72]) → C/E. Use `chordsEqualIgnoringBass` when only root+quality matter.
- `getStyle` throws on unknown ids — use `hasStyle(id)`. `'reference'` is not a style: imported songs use `reduceReference(song, level)` (midi/midiFile) instead of `arrange`.
- 'waltz' re-times charts to 3/4: arrangement.chart (not song.chart) is the truth for chordIndex/beats.
- 'gospel' plays a passing dim7 on the last beat of each chord (RH notes ≠ chart chord on that step).
- A song's mode comes from song.chart.mode (minor progressions use key 'A'/'D' with mode 'minor').

## Practice engine (practice/engine.ts)
- `start(now)` = beat 0 due NOW. The UI runs the count-in (audio backing has its own count-in: start the engine when backing beat 0 arrives — use `backing.beatToPerfMs(0)` / `onBeat`).
- Wait mode: steps without player notes for the chosen hands auto-complete silently; if the app plays the other hand, schedule those beats itself (e.g. play `accompanimentNotes` of skipped steps spread by their beat offsets) or use playalong.
- Current/next chord: `arrangement.steps[state.stepIndex].chordIndex`.
- 'chordChange' events carry `transition` (e.g. "G→Am") and fire after 'stepComplete' when a gap was measured.
- `beatToMs` uses session beats (loop pass × loopLengthBeats + beat).
- Events from start()/setTempoFactor are delivered on the next input()/tick().

## Coach / memory game
- Struggle (`assessStruggle`) is fed one accuracy per **chord loop** (one pass of the chord cycle, e.g. 4 bars), not per pass of a whole arrangement, so the coach can react within a few minutes. Keep the last ~6 loops. Other screens assessing struggle should use the same unit.
- MemoryState has `level` (next new round) and `roundLevel` (the round on screen — a retry after a level-down keeps the old level). `audio.stopPhrases()` stops only playNotes/playRecording phrases (live monitored notes and backings keep sounding); `stopAll()` stops everything.
- `applySession(progress, summary, previousAccuracies?)` — pass previous accuracies of this song for good guide fading (store.recordSession does this).
- MemoryGame: call `game.tick(performance.now())` every ~100 ms during 'yourTurn'. Round notes are in beats at `round.bpm` — play with `audio.playNotes(round.notes, round.bpm)`.

## MIDI / lights
- `NoteInput.inputId` is set for source 'midi' (the MIDI input port id) — match against `midiStatus.inputs` to name the device heard.
- `refreshMidi()` in AppContext re-requests access, re-scans ports and updates `midiStatus` (the header pill follows).
- MidiManager(nav?) — real navigator by default. Computer keyboard uses physical key positions (e.code): A W S E D F T G Y H U J K O L P ; and Z/X = octave down/up. Text inputs block it.
- `importSongFromMidi` throws `Error('No notes found in the selected MIDI tracks')` — catch & show. `parseMidiFile(...).tracks` are per-channel entries; pass indexes as `tracks`.
- Light driver ignores render while disabled. Drivers: MidiChannelLightDriver; `probeChannel(midi, outputId, channel)` for the setup wizard.
- computeGuide returns empty colour/safe/flash — screens fill them (flash after wrong note, safe/colour in colour lab via core/colour colourMap).
- `fitFrameToRange(frame, lo, hi)` exists in lights/guide for small keyboards.

## Audio
- `settings.backingVolume` drives `audio.setBackingVolume()` (AppContext applies it); the master gain stays at its default so the notes the app plays back to you don't follow the backing slider.
- `audio.resume()` must be called from a user gesture (AppContext.unlockAudio()).
- Extra: `playPad(pitchClasses, durSec)`, `setBackingVolume(v)`. Without AudioContext everything is silent but timing callbacks still work.
- setBpm applies at the scheduling horizon (~0.12 s).

## Profiles
- Profiles from the store are shared snapshots — never mutate; use store helpers/`update`.
- add/setActiveSongs throw with a friendly message ('up to 3 active songs') — show err.message.
- `findSong(id, profile)` resolves built-ins, imports, and `path-<stepId>` songs. `allSongs(profile)` excludes path songs.
