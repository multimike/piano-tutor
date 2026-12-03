/**
 * Shared domain types for Piano Tutor. Every module builds on these.
 * Keep this file free of runtime logic (constants are fine).
 */

// ─── Music primitives ────────────────────────────────────────────────────────

/** MIDI note number 0–127 (60 = middle C = C4). */
export type Midi = number;
/** Pitch class 0–11 (0 = C). */
export type PitchClass = number;

export type KeyName = 'C' | 'Db' | 'D' | 'Eb' | 'E' | 'F' | 'Gb' | 'G' | 'Ab' | 'A' | 'Bb' | 'B';
export type Mode = 'major' | 'minor';

export type ChordQuality =
  | 'maj' | 'min' | 'dim' | 'aug'
  | 'sus2' | 'sus4'
  | '7' | 'maj7' | 'm7' | 'm7b5' | 'dim7'
  | 'add9' | 'madd9' | '6' | 'm6'
  | '9' | 'maj9' | 'm9' | '7sus4';

export interface Chord {
  root: PitchClass;
  quality: ChordQuality;
  /** Slash-chord bass (e.g. G/B → bass = 11). Undefined = root in bass. */
  bass?: PitchClass;
}

/** A chord placed in time. Beats are quarter-note beats from the start of the chart. */
export interface ChordEvent {
  chord: Chord;
  startBeat: number;
  beats: number;
}

export interface ChordChart {
  key: KeyName;
  mode: Mode;
  /** 3 or 4 in practice. */
  beatsPerBar: number;
  bpm: number;
  events: ChordEvent[];
  /** Total length in beats (>= end of last event). */
  totalBeats: number;
}

export type Hand = 'L' | 'R';
export type HandsMode = 'both' | 'left' | 'right';

/** One note to play (or that the app plays). Times in beats. */
export interface NoteEvent {
  midi: Midi;
  startBeat: number;
  beats: number;
  hand: Hand;
  /** 1–127 */
  velocity: number;
}

/**
 * A "step" is a group of notes that start together (the tutor waits for these in wait mode).
 * Steps are ordered by startBeat. `notes` contains ALL notes starting at this step (both hands);
 * which ones the player must press depends on HandsMode (see practice engine).
 */
export interface Step {
  index: number;
  startBeat: number;
  notes: NoteEvent[];
  /** Index into chart.events of the chord sounding at this step. */
  chordIndex: number;
  /** True when this step is the first step of a new chord (chord-change moment). */
  isChordChange: boolean;
  /**
   * Imported parts: notes of the full part that this level leaves out, starting in this step's window
   * (from startBeat up to the next step). The app plays them so the song stays whole; never lit or scored.
   * The last step's window runs on into the next pass of the loop: notes before the first step are
   * listed there at startBeat + the loop length (see midi/midiFile assignStepBacking).
   */
  backing?: NoteEvent[];
}

export interface Arrangement {
  id: string;
  title: string;
  chart: ChordChart;
  /** Style id used to generate, or 'reference' for imported parts. */
  styleId: string;
  /** Reduction level for imported references (1–3, see midi/midiFile reduceReference), or style difficulty. */
  level: number;
  notes: NoteEvent[];
  steps: Step[];
  totalBeats: number;
  /**
   * Imported parts: every note of the full part left out at this level (the app plays them, quietly,
   * in play-along and wait mode). Absent when nothing is left out.
   */
  backingNotes?: NoteEvent[];
}

// ─── Styles / patterns ───────────────────────────────────────────────────────

export interface DrumPattern {
  /** Beat offsets within one bar where each drum hits. */
  kick: number[];
  snare: number[];
  hat: number[];
  /** Optional rim/side-stick hits. */
  rim?: number[];
}

/** Metadata about a style (the pattern internals live in core/patterns.ts). */
export interface StyleInfo {
  id: string;
  name: string;
  description: string;
  /** 1 (easiest) – 5 */
  difficulty: number;
  beatsPerBar: 3 | 4;
  /** 0.5 = straight 8ths; ~0.66 = swung */
  swing: number;
  /** The new skill this style teaches, shown to the learner. */
  newSkill: string;
  /** Typical tempo range. */
  bpmRange: [number, number];
  drums: DrumPattern;
  /** True if suitable while a singer sings (sparse). */
  singerFriendly: boolean;
  /** How the pattern should SOUND: which beats lean, held or short notes, pedal advice. Optional. */
  feel?: StyleFeel;
}

/** What the sustain pedal should do in a style. */
export type PedalAdvice = 'change' | 'light' | 'none';

/**
 * How a style should sound — beyond the right keys at the right time (see core/patterns STYLE feel
 * records and practice/touch for how it is measured). Everything here is advice: no stage, lit key or
 * accuracy score depends on it.
 */
export interface StyleFeel {
  /**
   * Bar positions that lean (a little firmer), in beats from the bar's start on the STRAIGHT grid:
   * 0 = beat 1, 2 = beat 3, 3.5 = the "and" of 4. Empty = no beat leans (an even touch is the goal).
   */
  accents: number[];
  /** 'held' = notes ring their full written length; 'short' = short and crisp. Absent = as written, not judged. */
  length?: 'held' | 'short';
  /** 'change' = change the pedal with each chord; 'light' = a little is fine; 'none' = leave it alone. */
  pedal: PedalAdvice;
  /** 'bass' = the left hand sits a little firmer under lighter right-hand chords. Absent = not judged. */
  balance?: 'bass';
  /** The touch in a few plain words, shown after "Feel: " — e.g. "firm on 1, light on 2 and 3". */
  text: string;
}

// ─── Songs, progressions and curriculum ──────────────────────────────────────

export interface Progression {
  id: string;
  name: string;
  /** Roman numerals, one per chord slot, e.g. ['I','V','vi','IV']. */
  numerals: string[];
  mode: Mode;
  description: string;
  /** Short mood description, e.g. "uplifting, anthemic". */
  feel: string;
  /** Bars per chord (default 1). */
  barsPerChord?: number;
  /** Lower = taught earlier. */
  order: number;
}

/** 'recorded' = a snippet the learner played in and the app analysed (key, tempo, metre, chords). */
export type SongSource = 'builtin' | 'progression' | 'imported' | 'recorded';

export interface Song {
  id: string;
  title: string;
  artist?: string;
  source: SongSource;
  chart: ChordChart;
  /** Style used by default ("the original feel"). Remixes are opt-in. */
  defaultStyleId: string;
  /** For imported songs: the reference part (the real rhythm/notes). */
  reference?: NoteEvent[];
  progressionId?: string;
  tags: string[];
  /** Free text shown on the song page. */
  notes?: string;
  /**
   * Imported songs: the file's other tracks, heard as the band (role 'backing') or as the singer
   * (role 'singer') in play-along; built-in carols: their tune as one 'singer' track, hummed
   * (core/carolTunes). Never lit, never scored, never used for key/chord detection.
   */
  backingTracks?: BackingTrack[];
  /** Recorded snippets: when it was played in and what kind of playing it was. */
  snippet?: SnippetInfo;
  /**
   * Built-in carols and Swedish songs only: the public-domain words, one verse per pass of the tune,
   * shown as Practice's karaoke line (see core/lyrics). Absent = no words (the tune is still hummed).
   */
  lyrics?: SongLyrics;
}

/**
 * The words of a built-in song, aligned to its hummed tune (core/lyrics: one syllable per tune note).
 * Public domain only: traditional, or every author / translator died in 1955 or earlier.
 */
export interface SongLyrics {
  /** Who wrote the words (and translator), with years, e.g. 'Words: Emmy Köhler (1898)'. Shown small. */
  credit: string;
  /**
   * One entry per verse; each verse is sung over one pass of the tune (pickup + bars). Tokens are
   * separated by whitespace: syllables of a word joined by '-' ("tom-te-gub-bar"), each taking ONE tune
   * note; '_' = the syllable before is held over the next note too (also inside a word: "Glo-_-ri-a");
   * '/' on its own = a line break; punctuation stays on its syllable ("glas-en,").
   */
  verses: string[];
}

export interface SnippetInfo {
  recordedAt: string;
  /** Mostly single notes, mostly chords, or both. */
  kind: 'melody' | 'chords' | 'mixed';
  /** How sure the tempo analysis was (0–1). */
  tempoConfidence: number;
}

/** What an imported MIDI track is used for. */
export type TrackRole = 'learn' | 'backing' | 'singer' | 'skip';

/** How the app sounds a backing or singer track ('piano' = the app's piano: the recorded grand or the classic synth, per settings; the rest are synthesised). */
export type TrackSound = 'piano' | 'bass' | 'pad' | 'voice';

export interface BackingTrack {
  /** Track name from the file (or "Track n"). */
  name: string;
  role: 'backing' | 'singer';
  sound: TrackSound;
  /**
   * In song beats, on the same grid and pickup shift as Song.reference. Built-in carols have no
   * reference: their tune is on the chart's grid, with its pickup at negative beats (sung with the
   * count-in, see backingTimeline pickup), so notes can start before beat 0.
   */
  notes: NoteEvent[];
}

/** Per-song volume of the imported band and singer, 0–1 (0 = off). Absent = the default. */
export interface TrackMix {
  backing?: number;
  singer?: number;
}

// ─── Colour (chord decoration) ───────────────────────────────────────────────

export type ColourCategory = 'voicing' | 'added-notes' | 'movement' | 'tension' | 'rhythm';

export interface ColourTechniqueInfo {
  id: string;
  name: string;
  /** 1 (simplest) – 5 */
  level: number;
  category: ColourCategory;
  description: string;
  /** Practical tip shown in the palette. */
  tip: string;
}

export interface ChordMatch {
  chord: Chord;
  symbol: string;
  /** 0 = root position, 1 = first inversion, ... */
  inversion: number;
  /** Labels of colour tones present beyond the triad, e.g. ['maj7','9']. */
  colourTones: string[];
  /** Higher = better match. */
  score: number;
}

export interface ColourFeedback {
  message: string;
  techniqueId?: string;
}

// ─── Live input ──────────────────────────────────────────────────────────────

export type InputSource = 'midi' | 'keyboard' | 'screen';

export interface NoteInput {
  type: 'on' | 'off';
  midi: Midi;
  velocity: number;
  /** performance.now() milliseconds. */
  timeMs: number;
  source: InputSource;
  /** For source 'midi': id of the MIDI input port it came from (match against MidiPortInfo.id). */
  inputId?: string;
}

export interface MidiPortInfo {
  id: string;
  name: string;
  manufacturer?: string;
}

// ─── Guide / lights ──────────────────────────────────────────────────────────

/**
 * Scaffolding that fades out:
 * 0 full guide → 1 chord changes only → 2 anchor note only → 3 hint on hesitation → 4 off
 */
export type GuideLevel = 0 | 1 | 2 | 3 | 4;

export interface GuideFrame {
  /** Keys to play now (steady light). */
  now: Midi[];
  /** Keys coming next (blink / dim). */
  next: Midi[];
  /** Colour-tone suggestions (colour lab / improvise). */
  colour: Midi[];
  /** "Safe" notes for improvising. */
  safe: Midi[];
  /** Brief correction flash (the right key after a wrong press). */
  flash: Midi[];
  /** Play a celebration sweep. */
  celebrate?: boolean;
}

export interface LightConfig {
  enabled: boolean;
  outputId?: string;
  /** 1–16 (human numbering). */
  channel: number;
  /** Velocity used for "now" lights. */
  velocity: number;
  /** Send CC7=0 on the channel so lit notes don't sound. */
  muteChannel: boolean;
  /** Lowest/highest MIDI note the lit keyboard has. */
  lowest: Midi;
  highest: Midi;
  /** Blink period for "next" notes in ms. */
  blinkMs: number;
}

// ─── Practice ────────────────────────────────────────────────────────────────

export type PracticeMode = 'wait' | 'playalong';

export interface TransitionStat {
  /** e.g. "Db→Gb" */
  key: string;
  gapsMs: number[];
}

export interface SessionStats {
  stepsTotal: number;
  stepsHit: number;
  wrongNotes: number;
  /** Per-step timing error (playalong) or hesitation (wait), ms. */
  timingErrorsMs: number[];
  /** Chord-change gaps grouped by transition. */
  transitions: TransitionStat[];
  /** 0–1 */
  accuracy: number;
  /** Std-dev of velocities of the player's notes (evenness of touch). */
  velocityStdDev: number;
  durationMs: number;
  /**
   * How it sounded (practice/touch). All three are OPTIONAL: sessions saved before they existed have
   * none, and each is left out when there was nothing to judge.
   * Pedal: only when the sustain pedal (real or virtual) was used in the session.
   */
  pedal?: PedalStats;
  /** Touch: only with a touch-sensitive MIDI keyboard (never for computer / on-screen keys or a fixed velocity). */
  touch?: TouchStats;
  /** Note lengths of the player's notes (any input). */
  length?: LengthStats;
}

/** How the pedal was used at one chord change (practice/touch classifyPedalChange). */
export type PedalChange = 'clean' | 'blurred' | 'dry';

/** Pedal use per chord change the learner played. clean + blurred + dry = changes. */
export interface PedalStats {
  changes: number;
  clean: number;
  blurred: number;
  dry: number;
  /** Transitions whose change blurred, most often first, e.g. [{ key: 'G→Am', count: 2 }]. */
  blurredTransitions: { key: string; count: number }[];
}

/** Mean, spread (population std-dev) and number of strikes of one group of the player's notes (MIDI velocity 1–127). */
export interface TouchGroup {
  mean: number;
  sd: number;
  n: number;
}

/**
 * Touch per group. A "strike" is one hand's notes of one step (a chord counts once). `accent` = strikes
 * on the style's accented beats, `other` = all the rest (every strike when the style has no accents);
 * `left` / `right` = per hand. A group with no strikes is left out.
 */
export interface TouchStats {
  accent?: TouchGroup;
  other?: TouchGroup;
  left?: TouchGroup;
  right?: TouchGroup;
}

/**
 * Note lengths: of `notes` measured player notes, `held` rang (nearly) their written length — or were
 * caught by the pedal — and `short` were let go quickly (well under a beat, no pedal). In a style whose
 * feel is 'short' only the notes written shorter than a beat are measured.
 */
export interface LengthStats {
  notes: number;
  held: number;
  short: number;
}

export interface SessionSummary {
  id: string;
  songId: string;
  styleId: string;
  mode: PracticeMode;
  handsMode: HandsMode;
  tempoFactor: number;
  guideLevel: GuideLevel;
  /** ISO timestamp */
  startedAt: string;
  stats: SessionStats;
  recordingId?: string;
  /** Played with easy chords (core/easyChords: sevenths as plain triads). Such a session counts for level 2 at most. */
  easyChords?: boolean;
}

export type Struggle = 'fine' | 'productive' | 'unproductive';

/** Mastery stages for a song (we agreed these in design). */
export type SongStage = 'chords' | 'pattern' | 'noLights' | 'singer' | 'done';

export interface SongProgress {
  songId: string;
  stage: SongStage;
  bestAccuracy: number;
  bestTempoFactor: number;
  /** Current recommended tempo factor (adaptive). */
  tempoFactor: number;
  guideLevel: GuideLevel;
  /** Median gap per transition per practice day: { "Db→Gb": [{date, medianMs}] } */
  transitionHistory: Record<string, { date: string; medianMs: number }[]>;
  sessions: number;
  lastPracticed?: string;
  /** Style chosen by the learner (defaults to song.defaultStyleId). */
  styleId?: string;
  /** Imported band / singer volumes chosen by the learner (absent = defaults by stage). */
  mix?: TrackMix;
  /**
   * The key the learner practises this song in (Practice's Key; absent = the written key). The tonic,
   * in the song's own mode (a minor song stores its minor tonic). Never set on jams (their id fixes
   * the key) or path / course exercises.
   */
  key?: KeyName;
  /**
   * Practice's Transpose: semitones the app's SOUND moves for this song (−6..6, never 0; absent = 0).
   * Lights, scoring, recordings and the chords shown stay at the keys you press.
   */
  transpose?: number;
  /** The highest playing level (practice/levels, 1–4) reached with a meaningful session at 70% or better. */
  bestLevel?: 1 | 2 | 3 | 4;
}

// ─── Recordings ──────────────────────────────────────────────────────────────

export interface RecordedNote {
  midi: Midi;
  velocity: number;
  startMs: number;
  durMs: number;
}

export interface Recording {
  id: string;
  profileId: string;
  songId: string;
  createdAt: string;
  bpm: number;
  notes: RecordedNote[];
}

// ─── Profiles ────────────────────────────────────────────────────────────────

/** The piano the app plays: the recorded grand piano (default) or the synthesised "Classic synth". */
export type PianoSound = 'recorded' | 'synth';

export interface ProfileSettings {
  midiInputId?: string;
  midiOutputId?: string;
  lights: LightConfig;
  /** Range of the main instrument (for the on-screen keyboard). */
  keyboardLowest: Midi;
  keyboardHighest: Midi;
  /** Let the app sound notes played on the computer/screen keyboard. */
  monitorInput: boolean;
  backingVolume: number;
  /** The app's piano sound. Absent = 'recorded' (profiles saved before the choice existed). */
  pianoSound?: PianoSound;
  defaultGuideLevel: GuideLevel;
  sessionMinutes: number;
  /** Practice's karaoke line (the words of a song that has them). Absent = on. */
  showWords?: boolean;
  /** A real sustain pedal has been seen (the first CC64 from a MIDI input). Absent = not yet. */
  pedalSeen?: true;
}

export interface PracticeDay {
  /** YYYY-MM-DD (local) */
  date: string;
  minutes: number;
  sessions: number;
}

// ─── Courses (progress only; content lives in src/courses) ───────────────────
/** A finished course lesson. Dates are local 'YYYY-MM-DD'. Keyed by globally unique lesson id. */
export interface LessonRecord {
  done: string;            // last date finished
  score: number;           // best score 0–1, 2 dp
  attempts: number;        // times finished by playing (0 when only tested out)
  /** 'check' = marked done by a passed Check; 'screen' = passed with on-screen/computer keys (rules waived). Absent = played normally. */
  via?: 'check' | 'screen';
}

/** The lesson a learner is in the middle of (one per course). */
export interface LessonInProgress {
  lessonId: string;
  stepId: string;                          // step to resume at
  results: Record<string, number>;         // stepId → score 0–1 (max 50 entries)
  /** True when any step was passed with no-MIDI waivers. */
  screen?: true;
}

export interface CourseProgress {
  startedAt: string;
  lastActive: string;
  /** Lesson to start at (set when a unit Check is passed). */
  placement?: string;
  /** checkId (unit id) → passed Check. Max 50. */
  checks: Record<string, { passed: string; score: number }>;
  current?: LessonInProgress;
}

/** Spaced-repetition state of one recap card. Key = `${lessonId}:${cardId}`. */
export interface RecapCardState {
  box: number;       // 1..5
  due: string;       // YYYY-MM-DD
  lapses: number;    // wrong answers
  reviews: number;   // answers given
  lastSeen?: string;
}

// ─── Today's session (the daily plan; the rules live in practice/todaySession) ──

/** The four slots of a daily plan, in playing order. An item's id is its kind (one item per kind). */
export type TodayItemKind = 'warmup' | 'new' | 'song' | 'high';

/** Where a plan item opens. Every shape is also a valid `Screen` (ui/services). */
export type TodayTarget =
  | { name: 'recap' }
  | { name: 'memory'; songId: string }
  | { name: 'practice'; songId: string }
  | { name: 'lesson'; courseId: string; lessonId: string };

export interface TodayItem {
  id: string;
  kind: TodayItemKind;
  title: string;
  /** One short friendly line: why this is in today's plan. */
  why: string;
  minutes: number;
  target: TodayTarget;
  /**
   * Lesson items only: where the lesson stood when the plan was made (`<stepId>:<results>`, '' = not
   * started), so "its step moved today" can be told from the course progress alone.
   */
  from?: string;
}

/** The plan for one local day. Made once and kept until the date changes, so it never reshuffles. */
export interface TodayPlan {
  /** YYYY-MM-DD (local) */
  date: string;
  items: TodayItem[];
  /** Ids of items their screen marked as finished (what the records can't tell: a memory game, a recap run). */
  done: string[];
  /** Set on a brand-new learner's plan (Home words it as the welcome). */
  first?: true;
}

export interface Profile {
  id: string;
  name: string;
  /** Emoji or short string */
  avatar: string;
  color: string;
  createdAt: string;
  settings: ProfileSettings;
  /** Max 3 (stretch / comfort / fun). */
  activeSongIds: string[];
  repertoire: { songId: string; completedAt: string }[];
  songProgress: Record<string, SongProgress>;
  /** 0–1 per style id */
  patternMastery: Record<string, number>;
  /** Chord symbols the learner has played successfully, e.g. ['C','G','Am','F']. */
  chordsKnown: string[];
  colourTechniquesTried: string[];
  practiceLog: PracticeDay[];
  /** Most recent session summaries (capped, newest last). */
  sessions: SessionSummary[];
  /** Songs imported from MIDI files. */
  importedSongs: Song[];
  memoryBest: Record<string, number>;
  /** lessonId → record (flat; lesson ids are globally unique). */
  lessons: Record<string, LessonRecord>;
  /** courseId → progress meta. */
  courses: Record<string, CourseProgress>;
  /** `${lessonId}:${cardId}` → recap schedule. */
  recap: Record<string, RecapCardState>;
  /** Today's session: the stored daily plan. Absent until Home makes one (and on profiles saved before it existed). */
  today?: TodayPlan;
}

export const MAX_ACTIVE_SONGS = 3;

/** One jam: a progression played with a pattern (style) in a key. Key = minor tonic for minor progressions. */
export interface JamCombo { progressionId: string; key: KeyName; styleId: string }

export type ProgressionGroupId = 'vamps' | 'pop' | 'rock' | 'classic' | 'minor' | 'jazz-blues';
export interface ProgressionGroup { id: ProgressionGroupId; title: string; blurb: string }
/** Catalogue data for a progression (core and library). */
export interface ProgressionMeta {
  group: ProgressionGroupId;
  /** 1–2 Easy, 3 Medium, 4–5 Hard. */
  level: 1 | 2 | 3 | 4 | 5;
  /** Genre/era only — never a song title. ≤ 60 chars. */
  heardIn: string;
  /** 1–3 style ids that sound great with it, best first. */
  suggested: string[];
}
/** A group of styles for pattern pickers. Every style is in exactly one group. */
export interface StyleGroup { id: string; title: string; blurb: string; styleIds: string[] }
