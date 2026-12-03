# Piano Tutor

A piano tutor for learning to **accompany** songs on a digital piano over USB MIDI. It focuses on chords, patterns and rhythm, and is designed to keep you wanting to practise.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173 in **Chrome or Edge** (Web MIDI is needed for a USB piano) and allow MIDI access when asked.
No piano connected? The computer keyboard works too: `A W S E D F T G Y H U J K O L P ;` play the notes,
and `Z` / `X` shift the octave down or up.
No sustain pedal? On the Practice screen and in the pedal lessons, hold `Space` or `V` for the pedal — or press
and hold the on-screen **Pedal** button. `Space` is the pedal only while no button, box or menu has focus (a
focused control keeps its `Space`); `V` also works with a button focused. A real pedal plugged into your piano
works everywhere, as before.

```bash
npm test          # unit + UI tests (Vitest)
npm run typecheck
npm run build     # production build in dist/
```

## Live site

https://pianotutor.ikanos.se — published by GitHub Pages from `main` on every push (`.github/workflows/deploy.yml`: tests, build, deploy).
Progress is kept in each visitor's own browser; move a profile between addresses with Profiles → Export / Import.

## What's inside

- **Today's session**: Home opens with one short plan for the day and one button — warm up (a quick recap or a memory game), one new thing (the next lesson of your course; First Steps for a beginner), your song, and something comfortable to end on. It fits the session length you chose in Settings (5 minutes is just "something new" and "your song"), ticks items off as you play them, and stays the same all day. It is only a suggestion: everything else is still on Home under "More to play", and nothing is ever cut off.
- **Courses**: short, plain-English lessons — First Steps (no music reading needed), Rhythm & Accompaniment Patterns, Chord loops, Pedal & Touch, Music Theory Basics, Play by Ear, Colour Your Chords, Boogie-Woogie and a seasonal Christmas Carols course.
  Each lesson mixes reading, playing (the lit keys show only what to press now), quick quizzes and a practice panel with the band. A short daily **Recap** brings back what you learned, a unit **Check** or a lesson **Quick check** lets you skip what you already know, and Home shows one **Today's tip**. Everything works with the on-screen keys or the computer keyboard.
- **Chord loops**: ten famous loops, one lesson each (I–V–vi–IV first, up to jazz ii–V–I and the 12-bar blues). Each opens on one page: the chords as chips you tap to hear and see on a keyboard, the mood, famous songs that use it (titles only, each checked against chord sheets by two fact-checkers) and the rhythms that suit it. Then you play it with the band at your own level, in any rhythm and any key. The **Christmas carols** work the same way, with the carol's story and the hummed tune and words while you play.
- **Onboarding** ends on "Have you played the piano before?": a beginner starts First Steps, anyone else picks a course (a quick Check skips what you know) or opens Jam.
- **Jam**: pick any of 36 common chord progressions (vamps, pop, rock, classic, minor, jazz & blues), any of 22 patterns and any of the 12 keys, hear it, then play it in Practice. It includes the five pop-piano patterns from the G-major sheets (Broken over octaves, Rocking 8ths, Falling cascade, Syncopated ballad, Kick-drum bass), played exactly as written whenever the chords are G, D, Em and C. Each combination keeps its own progress, and the session summary suggests the next step (one change at a time: new pattern, new chords or new key). Library → Progressions lists all 36 with a "Jam with it" button.
- **Practice** in *wait mode* (the app waits for you while a soft band holds the chord) or *play along* (backing band with count-in).
  A **level** sets everything in one tap: 1 First go (right hand, the band waits), 2 With the band, 3 Both hands, 4 Performer (full speed); each song remembers the highest level you reached. Songs with seventh chords offer **easy chords** (G7 played as G; levels 1–2 switch it on) without moving the tune or the words.
  It measures how quickly you find each chord change ("G→Am 140 ms"), adjusts the tempo for you, and fades out the guide lights as you improve. Without a lit-key keyboard no light options are shown anywhere; the on-screen help still fades by itself.
- **Pedal and touch** — how it sounds, not only which keys. Every pattern has one line of advice under the keyboard ("Feel: firm on 1, light on 2 and 3 · Pedal: a little, or none") next to a live pedal indicator. After a session the summary adds a line or two when there is something to say: "Pedal: 6 of 8 changes clean. G→Am blurred — lift just as you play the new chord." or "Touch: beat 1 led the bar (nice)." Touch needs a touch-sensitive piano; on the computer keyboard, the on-screen keys or a keyboard that sends one fixed strength it is simply not judged. None of it holds a song back (stages never depend on pedal or touch), and it never changes the lit keys. The **Pedal & Touch** course teaches it step by step: soft and loud, even hands, a lean on beat 1, long and short, bass under the chords, then what the pedal does, changing it with the chord, and when to leave it alone.
- **Styles** (22 patterns: the five sheet patterns, ballad pulse, broken chords, waltz, reggae, bossa, swing, gospel and more). Any song works with any style. Each song keeps its own feel by default, and remixing is opt-in.
- **Colour lab**: decorate chords (add9, maj7, sus4→3, secondary dominants, borrowed iv, passing diminished, two-five and more). The app names what you played.
- **Memory game** built from the song you're learning: musical call and response.
- **2–3 active songs**, a repertoire, "Day 1 vs today" recordings, and gentle "days played this week" instead of streaks.
- **Lit-key keyboards**: onboarding sets them up right away (a Casio LK is recognised and checked with a steady C E G; other keyboards get a steady middle C on channel 1, 2, … until it lights). Pressing Next (or Skip setup) while the Casio's C E G was showing counts as "yes, they lit up". Settings → Lit keys has the same "Find my channel" search.
- **MIDI import**: bring the real part of a song from your own MIDI file. You learn it in three levels: the right-hand pattern, then the bass, then the full part. At every level the app plays the notes you leave out, so it always sounds like the whole song.
- **Record a snippet**: play a melody or some chords (freely, or with a click) and the app works out the key, tempo, beats per bar, chords and rhythm. Check what it heard, fix half or double time if needed, and save it to practise like an import.
- **Keyboard size**: 37, 49, 61, 76 or 88 keys, or any range you set (onboarding can find it from the lowest and highest key you press). The songs are written for 61 keys and up and play exactly as written there. On a 49-key keyboard (C2–C6) the built-in songs still fit as they are. On 37 keys (C3–C6) the bass starts at C3, any note that would fall off the keyboard moves an octave onto it, and lessons take a written low note like C2 in any octave you have.
- **Profiles** are saved on this computer, in this browser (localStorage + IndexedDB). Export a profile to a JSON file as a backup.
- **Sound**: the app's piano is a recorded grand piano (1.1 MB of samples, loaded once and then cached by the browser) with a little room sound. Until it has loaded, or if it can't load, the app uses its built-in synth piano, which you can also pick in Settings → Sound ("Classic synth").

No copyrighted melodies, lyrics or signature parts are included. Built-in songs are chord charts only, apart from the public-domain Christmas songs' tunes and words below.
Piano samples: Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), via Tone.js — see `public/samples/piano/LICENSE.txt`.
The Christmas carols (Library → Songs → Christmas) are public-domain: you play the chords, and the app can hum the tune along with you. Each chart was checked bar by bar against a public-domain score, and each tune transcribed from one public-domain score, checked note by note against a second, with a third settling any differences.
Svenska julsånger, ten public-domain Swedish Christmas songs (Nu tändas tusen juleljus, Hej tomtegubbar, Sankta Lucia, Gläns över sjö och strand and more), sit right after the carols and work the same way: chords to play, the tune hummed along.

Words: in Practice, the Christmas songs show their words as a karaoke line above the chords, all verses, one verse per time through the tune (Words switch under "How you'll play"; on by default). Only public-domain texts are used: traditional, or every author and translator died in 1955 or earlier (Sankta Lucia is Sigrid Elmblad's older text). Each text was checked against an old print, and its sources are noted in `src/core/lyrics/`. Where a later verse has more syllables than the tune has notes (Jingle Bells verses 2–4, Up on the Housetop, Staffan), two quick syllables share a note, shown joined with ‿ as hymnals print it. Songs that would run over about 4 minutes with every verse (Jingle Bells, Gläns över sjö och strand) sing the remaining verses as Practice loops round.

Adding a course: see [docs/COURSES.md](docs/COURSES.md). Adding a progression or a pattern to Jam: see [docs/JAM.md](docs/JAM.md).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design principles and module map, and
[docs/INTEGRATION_NOTES.md](docs/INTEGRATION_NOTES.md) for module gotchas.

The `prototype/` folder holds the first Python chord-loop generator. Its MIDI files are used as test fixtures.

## Licence

The code is MIT-licensed: see [LICENSE](LICENSE). The piano samples keep their own licence (CC BY 3.0, `public/samples/piano/LICENSE.txt`), and the Christmas tunes and words are public domain.
