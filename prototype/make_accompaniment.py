#!/usr/bin/env python3
"""Generate a piano accompaniment lesson (JSON for the tutor + MIDI for listening).

Harmony: the I-IV-V-vi loop in D-flat major (Db - Gb - Ab - Bbm), one chord per bar,
4/4 at ~110 BPM. The arrangement (voicings and patterns) is an original,
beginner-friendly accompaniment, not a transcription of the recording.

Usage: python3 make_accompaniment.py [--key C]   (transpose to C for easier practice)
"""
import argparse
import json
import struct
from pathlib import Path

NOTE_NAMES_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

def name(midi):
    return f"{NOTE_NAMES_FLAT[midi % 12]}{midi // 12 - 1}"

# Voicings in Db major. LH = bass octave, RH = close-position triad with smooth voice leading.
CHORDS_DB = [
    {"chord": "Db",  "roman": "I",  "lh": [37, 49], "rh": [56, 61, 65]},  # Db2+Db3 | Ab3 Db4 F4
    {"chord": "Gb",  "roman": "IV", "lh": [30, 42], "rh": [58, 61, 66]},  # Gb1+Gb2 | Bb3 Db4 Gb4
    {"chord": "Ab",  "roman": "V",  "lh": [32, 44], "rh": [56, 60, 63]},  # Ab1+Ab2 | Ab3 C4 Eb4
    {"chord": "Bbm", "roman": "vi", "lh": [34, 46], "rh": [58, 61, 65]},  # Bb1+Bb2 | Bb3 Db4 F4
]
CHORD_NAMES = {"Db": ["Db", "Gb", "Ab", "Bbm"], "C": ["C", "F", "G", "Am"]}
TPQ = 480          # ticks per quarter note
BAR = TPQ * 4

def bar_events(chord, level):
    """Return list of (start_tick, dur_ticks, midi_note, hand) for one bar."""
    ev = []
    lh, rh = chord["lh"], chord["rh"]
    if level == 1:      # whole-note chords, both hands together
        ev += [(0, BAR, n, "L") for n in lh]
        ev += [(0, BAR, n, "R") for n in rh]
    elif level == 2:    # LH whole note, RH pulsing quarter chords
        ev += [(0, BAR, n, "L") for n in lh]
        for beat in range(4):
            ev += [(beat * TPQ, TPQ - 40, n, "R") for n in rh]
    elif level == 3:    # ballad: LH octave on 1, fifth on 3; RH quarters + push on "and" of 4
        root = lh[0]
        ev += [(0, 2 * TPQ, n, "L") for n in lh]
        ev += [(2 * TPQ, 2 * TPQ, root + 7, "L"), (2 * TPQ, 2 * TPQ, root + 12, "L")]
        for t in (0, TPQ, 2 * TPQ, 3 * TPQ):
            ev += [(t, TPQ // 2 + 160, n, "R") for n in rh]
        ev += [(3 * TPQ + TPQ // 2, TPQ // 2 - 20, n, "R") for n in rh]
    return ev

def write_midi(path, events, bpm):
    """Minimal type-0 MIDI writer (no dependencies)."""
    msgs = []
    for start, dur, note, hand in events:
        vel = 70 if hand == "L" else 62
        msgs.append((start, 1, bytes([0x90, note, vel])))
        msgs.append((start + dur, 0, bytes([0x80, note, 0])))
    msgs.sort(key=lambda m: (m[0], m[1]))  # note-offs before note-ons at same tick

    def vlq(v):
        out = [v & 0x7F]
        v >>= 7
        while v:
            out.append((v & 0x7F) | 0x80)
            v >>= 7
        return bytes(reversed(out))

    track = bytearray()
    track += vlq(0) + b"\xFF\x51\x03" + int(60_000_000 / bpm).to_bytes(3, "big")
    track += vlq(0) + b"\xFF\x58\x04\x04\x02\x18\x08"   # 4/4
    track += vlq(0) + b"\xC0\x00"                        # Acoustic Grand Piano
    last = 0
    for tick, _, data in msgs:
        track += vlq(tick - last) + data
        last = tick
    track += vlq(0) + b"\xFF\x2F\x00"
    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, TPQ)
    path.write_bytes(header + b"MTrk" + struct.pack(">I", len(track)) + bytes(track))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--key", choices=["Db", "C"], default="Db")
    ap.add_argument("--bpm", type=int, default=110)
    ap.add_argument("--loops", type=int, default=4, help="times the 4-bar loop repeats in the MIDI")
    ap.add_argument("--out", default="out")
    args = ap.parse_args()

    shift = -1 if args.key == "C" else 0
    chords = [
        {**c, "chord": CHORD_NAMES[args.key][i],
         "lh": [n + shift for n in c["lh"]], "rh": [n + shift for n in c["rh"]]}
        for i, c in enumerate(CHORDS_DB)
    ]
    out = Path(args.out)
    out.mkdir(exist_ok=True)

    lesson = {
        "title": "Someone You Loved - accompaniment (simplified)",
        "key": f"{args.key} major", "time_signature": "4/4", "bpm": args.bpm,
        "ticks_per_quarter": TPQ,
        "progression": [{"bar": i + 1, "chord": c["chord"], "roman": c["roman"],
                         "left_hand": [name(n) for n in c["lh"]],
                         "right_hand": [name(n) for n in c["rh"]]} for i, c in enumerate(chords)],
        "form_note": "The 4-bar loop repeats through the song; follow the recording for section lengths.",
        "levels": {},
    }
    for level in (1, 2, 3):
        events = []
        for loop in range(args.loops):
            for i, c in enumerate(chords):
                offset = (loop * 4 + i) * BAR
                events += [(s + offset, d, n, h) for s, d, n, h in bar_events(c, level)]
        events.sort()
        # Steps the tutor waits for: groups of notes that start together.
        steps = {}
        for s, d, n, h in events:
            steps.setdefault(s, []).append({"midi": n, "name": name(n), "hand": h, "dur": d})
        lesson["levels"][str(level)] = [{"tick": t, "notes": ns} for t, ns in sorted(steps.items())]
        write_midi(out / f"someone_you_loved_{args.key}_level{level}.mid", events, args.bpm)

    (out / f"someone_you_loved_{args.key}.json").write_text(json.dumps(lesson, indent=2))
    print(f"Wrote lesson JSON and 3 MIDI files to {out}/")

if __name__ == "__main__":
    main()
