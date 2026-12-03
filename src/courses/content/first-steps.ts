/**
 * First Steps — the beginner course. Every lesson is Level 1 and needs no music reading.
 * Ids are forever (see docs/COURSES.md): never rename a shipped id; retire it in registry.ts instead.
 */
import type { ChartSpec, Course } from '../types';

/** I–V–vi–IV in C: C G Am F. */
const AXIS_C: ChartSpec = { from: 'numerals', numerals: ['I', 'V', 'vi', 'IV'], key: 'C' };
/** One chord per bar, two bars each: C C F F G G C C. */
const BEAT_CHART: ChartSpec = { from: 'bars', bars: 'C|C|F|F|G|G|C|C', key: 'C', beatsPerBar: 4 };

export const FIRST_STEPS: Course = {
  id: 'first-steps',
  title: 'First Steps',
  tagline: 'Brand new to the keys? Start here — no music reading needed.',
  description:
    'Find your way around the keyboard, learn your first four chords and play along with a band. ' +
    'Lessons are short, and lit keys always show you what to press.',
  icon: 'keys',
  forBeginners: true,
  units: [
    // ─── Unit 1 ──────────────────────────────────────────────────────────────
    {
      id: 'fs-start',
      title: 'Get started',
      summary: 'Get comfortable, check the app can hear you, and learn what the lights mean.',
      lessons: [
        {
          id: 'fs-setup',
          title: 'Get set up',
          level: 1,
          minutes: 4,
          summary: 'Sit comfortably and check the app can hear you.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Getting comfortable',
              text: [
                'Sit facing the middle of the keyboard, forearms level with the keys, feet flat on the floor. Let your shoulders drop.',
                "A piano, your computer's letter keys or the keys on screen all work. No piano? Tap the keys, or use A S D F G H J K — Z and X move down and up.",
                'Nothing happening when you press a key on your piano? Open Settings → Piano connection.',
              ],
              diagram: { from: 'C3', to: 'C5', labels: 'none' },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Press any key',
              play: {
                prompt: "Press any key — we're checking we can hear you.",
                target: { kind: 'any' },
                show: 'none',
                success: 'Got it — we can hear you.',
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Press the lit key',
              play: {
                prompt: "When a key lights up, that's the one to press now. Press the lit key.",
                target: { kind: 'note', note: 'C4', octave: 'exact' },
                show: 'lit',
                success: "That's it: a lit key means press it now.",
              },
            },
          ],
          recap: [
            {
              id: 'lit-key',
              kind: 'quiz',
              quiz: {
                question: 'On the keyboard, a lit key means…',
                options: ['press it now', "don't touch it", 'play it later'],
                answer: 0,
                explain: 'A lit key is always a key to press right now.',
              },
            },
          ],
        },
        {
          id: 'fs-high-low',
          title: 'Low, high and the middle',
          level: 1,
          minutes: 5,
          summary: 'Hear how the sound goes from low on the left to high on the right.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Left is low, right is high',
              text: [
                'Keys on the left sound low and deep. Keys on the right sound high and bright. Each key is a little higher than the one to its left.',
                'Press Hear it for a very low key, then a very high one.',
              ],
              diagram: { from: 'C2', to: 'C6', labels: 'none' },
              sound: { kind: 'notes', notes: ['C2', 'C6'], beats: 2 },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'A low key',
              play: {
                prompt: 'Play any low key — far to the left.',
                target: { kind: 'zone', below: 'C3' },
                show: 'hint',
                hints: ['Go further left', 'Right at the left end — on computer keys, press Z to move down'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'A high key',
              play: {
                prompt: 'Now any high key — far to the right.',
                target: { kind: 'zone', above: 'C5' },
                show: 'hint',
                hints: ['Go further right', 'Right at the right end — on computer keys, press X to move up'],
              },
            },
            { id: 'd1', kind: 'quiz', title: 'Higher or lower?', quiz: { type: 'drill', gen: { gen: 'high-low' }, count: 4, pass: 3 } },
            { id: 'd2', kind: 'quiz', title: 'Up or down?', quiz: { type: 'drill', gen: { gen: 'up-down' }, count: 3, pass: 2 } },
          ],
          recap: [
            { id: 'high-low', kind: 'drill', gen: { gen: 'high-low' } },
            { id: 'up-down', kind: 'drill', gen: { gen: 'up-down' } },
          ],
        },
      ],
    },

    // ─── Unit 2 ──────────────────────────────────────────────────────────────
    {
      id: 'fs-keyboard',
      title: 'Find your way around',
      summary: 'Black-key groups, finding C, and the names of the white keys.',
      check: {
        intro: 'Show what you know about finding your way around. Get most of these right and the unit is marked done.',
        items: [
          {
            id: 'bigger-group',
            kind: 'quiz',
            quiz: {
              question: 'How many black keys are in the bigger group?',
              options: ['2', '3', '4'],
              answer: 1,
              explain: 'Black keys come in twos and threes — the bigger group has three.',
            },
          },
          { id: 'find-c', kind: 'play', play: { prompt: 'Play any C.', target: { kind: 'pitch', pitch: 'C' }, show: 'none' } },
          { id: 'find-e', kind: 'play', play: { prompt: 'Play any E.', target: { kind: 'pitch', pitch: 'E' }, show: 'none' } },
          { id: 'find-f', kind: 'play', play: { prompt: 'Play any F.', target: { kind: 'pitch', pitch: 'F' }, show: 'none' } },
          { id: 'name-key', kind: 'drill', gen: { gen: 'note-name' } },
        ],
        pass: 0.8,
      },
      lessons: [
        {
          id: 'fs-black-keys',
          title: 'Twos and threes',
          level: 1,
          minutes: 5,
          summary: 'Black keys come in groups — they are your map of the keyboard.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'A map made of black keys',
              text: [
                'Look at the black keys: they come in groups of two and groups of three, all the way along the keyboard.',
                'These groups are your map. Every white key can be found from them.',
              ],
              diagram: { from: 'C3', to: 'B4', blackKeys: true, labels: 'none' },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'A group of two',
              play: {
                prompt: 'Press the two black keys of any group of two.',
                target: { kind: 'keys', notes: ['C#4', 'D#4'] },
                show: 'hint',
                hints: ['Two black keys sitting close together', "There's a group of two just right of middle C"],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'A group of three',
              play: {
                prompt: 'Now the three black keys of any group of three.',
                target: { kind: 'keys', notes: ['F#4', 'G#4', 'A#4'] },
                show: 'hint',
                hints: ['Three black keys side by side', 'Look just to the right of a group of two'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Count them',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'How many black keys are in the bigger group?',
                  options: ['2', '3', '4'],
                  answer: 1,
                  explain: 'Twos and threes — the bigger group has three black keys.',
                  diagram: { from: 'C4', to: 'B4', blackKeys: true, labels: 'none' },
                },
              },
            },
          ],
          recap: [
            {
              id: 'group-of-three',
              kind: 'play',
              play: {
                prompt: 'Press the three black keys of any group of three.',
                target: { kind: 'keys', notes: ['F#4', 'G#4', 'A#4'] },
                show: 'none',
              },
            },
            {
              id: 'groups-of',
              kind: 'quiz',
              quiz: {
                question: 'Black keys come in groups of two and…',
                options: ['three', 'four', 'five'],
                answer: 0,
                explain: 'Twos and threes, all the way along the keyboard.',
              },
            },
          ],
        },
        {
          id: 'fs-find-c',
          title: 'Finding C',
          level: 1,
          minutes: 6,
          summary: 'Find every C on the keyboard — and middle C.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'C lives by the twos',
              text: [
                "C is the white key just left of every group of two black keys. Find a group of two, step one key left, and you're on a C.",
              ],
              diagram: {
                from: 'C3',
                to: 'C6',
                keys: [
                  { note: 'C3', label: 'C' },
                  { note: 'C4', label: 'C' },
                  { note: 'C5', label: 'C' },
                  { note: 'C6', label: 'C' },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Three different Cs',
              play: {
                prompt: 'Play three different Cs.',
                target: { kind: 'pitch', pitch: 'C', distinct: 3 },
                show: 'hint',
                hints: ['Find a group of two black keys', 'C is the white key just to its left'],
              },
            },
            {
              id: 'r2',
              kind: 'read',
              title: 'Middle C',
              text: [
                "Middle C is the C nearest the middle — on an 88-key piano it's the 4th C from the left, on a 61- or 49-key keyboard (like the LK-280) the 3rd, on 37 keys the 2nd; usually right in front of the brand name.",
              ],
              diagram: { from: 'C3', to: 'C5', keys: [{ note: 'C4', label: 'C' }] },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Find middle C',
              play: {
                prompt: 'Play middle C.',
                target: { kind: 'note', note: 'C4', octave: 'exact' },
                show: 'hint',
                hints: ['The C closest to the middle', 'Just left of the two black keys nearest the middle'],
                success: "That's middle C — your home base.",
              },
            },
          ],
          recap: [
            { id: 'any-c', kind: 'play', play: { prompt: 'Play any C.', target: { kind: 'pitch', pitch: 'C' }, show: 'none' } },
            {
              id: 'middle-c',
              kind: 'play',
              play: { prompt: 'Play middle C.', target: { kind: 'note', note: 'C4', octave: 'exact' }, show: 'none' },
            },
          ],
        },
        {
          id: 'fs-cde',
          title: 'Around the twos',
          level: 1,
          minutes: 5,
          summary: 'C, D and E live around every group of two black keys.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'C, D and E',
              text: ['C is just left of the two black keys, D sits between them, and E is just right of them.'],
              diagram: {
                from: 'C4',
                to: 'E4',
                keys: [
                  { note: 'C4', label: 'C' },
                  { note: 'D4', label: 'D' },
                  { note: 'E4', label: 'E' },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Find D',
              play: {
                prompt: 'D sits between the two black keys. Play any D.',
                target: { kind: 'pitch', pitch: 'D' },
                show: 'hint',
                hints: ['Find a group of two black keys', 'The white key in the middle of it'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Find E',
              play: {
                prompt: 'E is just right of the two black keys. Play any E.',
                target: { kind: 'pitch', pitch: 'E' },
                show: 'hint',
                hints: ['Find a group of two black keys', 'The white key just to its right'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'C, D, E',
              play: {
                prompt: 'Play C, D, E going up.',
                target: { kind: 'sequence', items: [{ note: 'C4' }, { note: 'D4' }, { note: 'E4' }] },
                show: 'hint',
                hints: ['Start just left of a group of two black keys', 'Then the next two white keys to the right'],
              },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'Name that key',
              quiz: { type: 'drill', gen: { gen: 'note-name', from: 'C4', to: 'E4' }, count: 3, pass: 2 },
            },
          ],
          recap: [
            { id: 'any-d', kind: 'play', play: { prompt: 'Play any D.', target: { kind: 'pitch', pitch: 'D' }, show: 'none' } },
            { id: 'any-e', kind: 'play', play: { prompt: 'Play any E.', target: { kind: 'pitch', pitch: 'E' }, show: 'none' } },
          ],
        },
        {
          id: 'fs-fgab',
          title: 'Around the threes',
          level: 1,
          minutes: 6,
          summary: 'F, G, A and B live around every group of three black keys.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'F, G, A and B',
              text: [
                'F is just left of the three black keys and B is just right of them. G and A sit inside the group.',
                'From C the letters go C D E F G A B — then C again. Only seven letters, over and over.',
              ],
              diagram: {
                from: 'F4',
                to: 'B4',
                keys: [
                  { note: 'F4', label: 'F' },
                  { note: 'G4', label: 'G' },
                  { note: 'A4', label: 'A' },
                  { note: 'B4', label: 'B' },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Find F',
              play: {
                prompt: 'Play any F — just left of a group of three black keys.',
                target: { kind: 'pitch', pitch: 'F' },
                show: 'hint',
                hints: ['Find a group of three black keys', 'The white key just to its left'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Find B',
              play: {
                prompt: 'Play any B — just right of a group of three black keys.',
                target: { kind: 'pitch', pitch: 'B' },
                show: 'hint',
                hints: ['Find a group of three black keys', 'The white key just to its right'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'Find G',
              play: {
                prompt: 'Play any G — the first white key inside a group of three.',
                target: { kind: 'pitch', pitch: 'G' },
                show: 'hint',
                hints: ['Find a group of three black keys', 'G sits between its first and second black keys'],
              },
            },
            {
              id: 'p4',
              kind: 'play',
              title: 'All the letters',
              play: {
                prompt: 'Play all the letters from C up to the next C.',
                target: {
                  kind: 'sequence',
                  items: [
                    { note: 'C4' }, { note: 'D4' }, { note: 'E4' }, { note: 'F4' },
                    { note: 'G4' }, { note: 'A4' }, { note: 'B4' }, { note: 'C5' },
                  ],
                },
                show: 'hint',
                hints: ['One finger is fine — or tuck your thumb under after E', 'After B comes C again'],
              },
            },
            {
              id: 'd1',
              kind: 'quiz',
              title: 'Name that key',
              quiz: { type: 'drill', gen: { gen: 'note-name' }, count: 5, pass: 4 },
            },
          ],
          recap: [
            { id: 'name-key', kind: 'drill', gen: { gen: 'note-name' } },
            { id: 'any-g', kind: 'play', play: { prompt: 'Play any G.', target: { kind: 'pitch', pitch: 'G' }, show: 'none' } },
            { id: 'any-a', kind: 'play', play: { prompt: 'Play any A.', target: { kind: 'pitch', pitch: 'A' }, show: 'none' } },
          ],
        },
      ],
    },

    // ─── Unit 3 ──────────────────────────────────────────────────────────────
    {
      id: 'fs-hands',
      title: 'Hands and fingers',
      summary: 'Finger numbers, and a home position for both hands.',
      lessons: [
        {
          id: 'fs-fingers',
          title: 'Finger numbers',
          level: 1,
          minutes: 4,
          summary: 'Thumb is 1, little finger is 5 — on both hands.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Numbers for your fingers',
              text: [
                'Each finger has a number: your thumb is 1, then 2, 3 and 4, and your little finger is 5.',
                "It's the same on both hands, so both thumbs are 1 and both little fingers are 5.",
              ],
              diagram: {
                from: 'C4',
                to: 'G4',
                keys: [
                  { note: 'C4', label: '1' },
                  { note: 'D4', label: '2' },
                  { note: 'E4', label: '3' },
                  { note: 'F4', label: '4' },
                  { note: 'G4', label: '5' },
                ],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Finger 3',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which finger is number 3?',
                  options: ['Thumb', 'Middle finger', 'Little finger'],
                  answer: 1,
                  explain: 'Count from the thumb: 1 thumb, 2 pointer, 3 middle finger.',
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: 'Left hand',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Left hand: which finger is 1?',
                  options: ['Thumb', 'Little finger'],
                  answer: 0,
                  explain: 'Both hands count from the thumb, so the left thumb is 1 too.',
                },
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Fingers 1 to 5',
              play: {
                prompt: 'Right thumb on middle C, then play fingers 1-2-3-4-5, one white key each.',
                target: {
                  kind: 'sequence',
                  items: [{ note: 'C4' }, { note: 'D4' }, { note: 'E4' }, { note: 'F4' }, { note: 'G4' }],
                  octave: 'exact',
                },
                show: 'hint',
                hints: ['Start on middle C with your thumb', 'One finger per white key, going right'],
                success: 'We check the notes — you keep an eye on the fingers.',
              },
            },
          ],
          recap: [
            {
              id: 'finger-3',
              kind: 'quiz',
              quiz: {
                question: 'Finger 3 is your…',
                options: ['middle finger', 'thumb', 'little finger'],
                answer: 0,
                explain: 'Count from the thumb: 1, 2, 3 — the middle finger.',
              },
            },
            {
              id: 'finger-5',
              kind: 'quiz',
              quiz: {
                question: 'Finger 5 is your…',
                options: ['little finger', 'thumb'],
                answer: 0,
                explain: 'The thumb is 1 and the little finger is 5, on both hands.',
              },
            },
          ],
        },
        {
          id: 'fs-c-position',
          title: 'Home position, both hands',
          level: 1,
          minutes: 6,
          summary: 'A place for every finger, around middle C.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Home position',
              text: [
                'Right hand: thumb on middle C, then one finger per white key, up to your little finger on G.',
                'Left hand: little finger on the C below middle C, then one finger per white key, up to your thumb on G.',
              ],
              diagram: {
                from: 'C3',
                to: 'G4',
                keys: [
                  { note: 'C3', label: '5' },
                  { note: 'G3', label: '1' },
                  { note: 'C4', label: '1' },
                  { note: 'G4', label: '5' },
                ],
              },
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'Right hand, walking down',
              play: {
                prompt: 'Right hand: start with your little finger on G and walk down, one key per finger, to your thumb on middle C.',
                target: {
                  kind: 'sequence',
                  items: [{ note: 'G4' }, { note: 'F4' }, { note: 'E4' }, { note: 'D4' }, { note: 'C4' }],
                  octave: 'exact',
                },
                show: 'hint',
                hints: ['Little finger starts on the G above middle C', 'Finish on middle C with your thumb'],
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Left hand, walking up',
              play: {
                prompt: 'Left hand: little finger on the C below middle C, then walk up, one key per finger, to your thumb on G.',
                target: {
                  kind: 'sequence',
                  items: [{ note: 'C3' }, { note: 'D3' }, { note: 'E3' }, { note: 'F3' }, { note: 'G3' }],
                  octave: 'exact',
                },
                show: 'hint',
                hints: ['Start on the C just below middle C', 'Little finger first, thumb last'],
                range: ['C2', 'C5'],
              },
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'Both Cs',
              play: {
                prompt: 'Both Cs together: the one under your left little finger and middle C under your right thumb.',
                target: { kind: 'keys', notes: ['C3', 'C4'], octave: 'exact' },
                show: 'hint',
                hints: ['Left little finger and right thumb', 'Two Cs, one in each hand'],
              },
            },
          ],
          recap: [
            {
              id: 'c-e-g',
              kind: 'play',
              play: {
                prompt: 'Right hand in home position: play C, E and G, one after another.',
                target: { kind: 'sequence', items: [{ note: 'C4' }, { note: 'E4' }, { note: 'G4' }] },
                show: 'none',
              },
            },
            {
              id: 'right-thumb',
              kind: 'quiz',
              quiz: {
                question: 'In home position, where does your right thumb go?',
                options: ['Middle C', 'G', 'The lowest key'],
                answer: 0,
                explain: 'Home position starts with the right thumb on middle C.',
              },
            },
          ],
        },
      ],
    },

    // ─── Unit 4 ──────────────────────────────────────────────────────────────
    {
      id: 'fs-chords',
      title: 'Your first chords',
      summary: 'C, F, G and A minor, a steady beat, and both hands together.',
      check: {
        intro: 'Already know your first chords? Show us and skip ahead.',
        items: [
          { id: 'c-chord', kind: 'play', play: { prompt: 'Play a C chord.', target: { kind: 'chord', chord: 'C' }, show: 'none' } },
          { id: 'f-chord', kind: 'play', play: { prompt: 'Play an F chord.', target: { kind: 'chord', chord: 'F' }, show: 'none' } },
          { id: 'am-chord', kind: 'play', play: { prompt: 'Play an A minor chord.', target: { kind: 'chord', chord: 'Am' }, show: 'none' } },
          {
            id: 'beats-in-bar',
            kind: 'quiz',
            quiz: {
              question: 'In 4/4, how many beats are in each bar?',
              options: ['4', '3', '8'],
              answer: 0,
              explain: '4/4 means four beats in every bar: count 1 2 3 4.',
            },
          },
        ],
        pass: 0.75,
      },
      lessons: [
        {
          id: 'fs-c-chord',
          title: 'The C chord',
          level: 1,
          minutes: 6,
          summary: 'Your first chord: three notes played together.',
          knownIf: { chords: ['C'] },
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Play one, skip one',
              text: [
                "Play one white key, skip one, play one, skip one, play one: C E G with fingers 1-3-5. That's a C chord.",
              ],
              diagram: {
                from: 'C4',
                to: 'C5',
                keys: [
                  { note: 'C4', label: '1' },
                  { note: 'E4', label: '3' },
                  { note: 'G4', label: '5' },
                ],
              },
              sound: { kind: 'chords', chords: ['C'] },
              chords: ['C'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'With the lights',
              play: {
                prompt: 'Play the lit keys — all three together, or one at a time.',
                target: { kind: 'chord', chord: 'C' },
                show: 'lit',
                success: "That's a C chord.",
              },
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'Without the lights',
              play: {
                prompt: 'Now without the lights: play a C chord.',
                target: { kind: 'chord', chord: 'C' },
                show: 'hint',
                hints: ['Thumb on C', 'Skip one white key between each finger'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Which notes?',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which notes make a C chord?',
                  options: ['C D E', 'C E G', 'C F A'],
                  answer: 1,
                  explain: 'Play one, skip one: C, E and G.',
                },
              },
            },
          ],
          recap: [
            { id: 'play-c', kind: 'play', play: { prompt: 'Play a C chord.', target: { kind: 'chord', chord: 'C' }, show: 'none' } },
            {
              id: 'c-notes',
              kind: 'quiz',
              quiz: {
                question: 'A C chord is…',
                options: ['C E G', 'C D E', 'C F A'],
                answer: 0,
                explain: 'One, skip one, one, skip one, one: C, E and G.',
              },
            },
          ],
        },
        {
          id: 'fs-f-g-am',
          title: 'F, G and A minor',
          level: 1,
          minutes: 9,
          summary: 'Three more chords, each a small move from C.',
          knownIf: { chords: ['F', 'G', 'Am'] },
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'F the easy way',
              text: ['Keep your thumb on C. Put finger 4 on F and stretch your little finger up to A: C F A is an F chord.'],
              diagram: {
                from: 'B3',
                to: 'A4',
                keys: [
                  { note: 'C4', label: '1' },
                  { note: 'F4', label: '4' },
                  { note: 'A4', label: '5' },
                ],
              },
              sound: { kind: 'chords', chords: ['C', 'F'] },
              chords: ['F'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'F',
              play: {
                prompt: 'Play an F chord: thumb on C, then F and A.',
                target: { kind: 'chord', chord: 'F' },
                show: 'hint',
                hints: ['Thumb stays on C', 'C, F and A'],
              },
            },
            {
              id: 'r2',
              kind: 'read',
              title: 'G the easy way',
              text: ['From C, slide your thumb down to B, put finger 2 on D and keep your little finger on G: B D G is a G chord.'],
              diagram: {
                from: 'G3',
                to: 'G4',
                keys: [
                  { note: 'B3', label: '1' },
                  { note: 'D4', label: '2' },
                  { note: 'G4', label: '5' },
                ],
              },
              sound: { kind: 'chords', chords: ['C', 'G'] },
              chords: ['G'],
            },
            {
              id: 'p2',
              kind: 'play',
              title: 'G',
              play: {
                prompt: 'Play a G chord: B, D and G.',
                target: { kind: 'chord', chord: 'G' },
                show: 'hint',
                hints: ['Thumb on the white key just left of C', 'B, D and G'],
              },
            },
            {
              id: 'r3',
              kind: 'read',
              title: 'A minor — the sad one',
              text: [
                'A C E: start from your C chord, keep C and E, and move G up one white key to A. It is the same play-one-skip-one shape, starting two white keys below C. Listen to how it sounds sadder.',
              ],
              diagram: {
                from: 'A3',
                to: 'E4',
                keys: [
                  { note: 'A3', label: '1' },
                  { note: 'C4', label: '3' },
                  { note: 'E4', label: '5' },
                ],
              },
              sound: { kind: 'chords', chords: ['C', 'Am'] },
              chords: ['Am'],
            },
            {
              id: 'p3',
              kind: 'play',
              title: 'A minor',
              play: {
                prompt: 'Play an A minor chord: A, C and E.',
                target: { kind: 'chord', chord: 'Am' },
                show: 'hint',
                hints: ['Start from C E G, keep C and E, and move G up to A', 'A, C and E'],
              },
            },
            {
              id: 'r4',
              kind: 'read',
              title: 'Same chord, different order',
              text: [
                "F A C and C F A are both F — any order of the same three letters makes the same chord. In practice the lights often pick the closest notes, so don't be surprised.",
              ],
              chords: ['F', 'G', 'Am'],
            },
            {
              id: 'p4',
              kind: 'play',
              title: 'All four',
              play: {
                prompt: 'Play C, then G, then A minor, then F.',
                target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G' }, { chord: 'Am' }, { chord: 'F' }] },
                show: 'hint',
                hints: ['C E G, then B D G', 'Then A C E, then C F A'],
              },
            },
          ],
          recap: [
            { id: 'play-f', kind: 'play', play: { prompt: 'Play an F chord.', target: { kind: 'chord', chord: 'F' }, show: 'none' } },
            { id: 'play-g', kind: 'play', play: { prompt: 'Play a G chord.', target: { kind: 'chord', chord: 'G' }, show: 'none' } },
            { id: 'play-am', kind: 'play', play: { prompt: 'Play an A minor chord.', target: { kind: 'chord', chord: 'Am' }, show: 'none' } },
          ],
        },
        {
          id: 'fs-steady-beat',
          title: 'Keep a steady beat',
          level: 1,
          minutes: 7,
          summary: 'Count 1 2 3 4 and play chords in time with the band.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Feel the beat',
              text: [
                'Music has a steady pulse called the beat. Count 1 2 3 4 — each group of four is a bar. Music counted in fours like this is called 4/4 (say "four four"): four beats in every bar.',
                "In practice, the strip shows the chords in order and the highlighted one is now. 'Wait for me' waits until you play; 'Play along' keeps going with the band.",
              ],
              sound: { kind: 'groove', chart: { from: 'numerals', numerals: ['I'], key: 'C' }, styleId: 'pulse', bars: 2 },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'One chord per bar',
              text: 'Play each chord once at the start of the bar and hold it while you count 1 2 3 4.',
              chart: BEAT_CHART,
              styleId: 'whole',
              hands: 'right',
              goal: { accuracy: 0.7, mode: 'playalong', minTempo: 0.5 },
            },
            {
              id: 'pr2',
              kind: 'practice',
              title: 'Four per bar',
              text: 'Now play the chord on every count: 1 2 3 4.',
              chart: BEAT_CHART,
              styleId: 'pulse',
              hands: 'right',
              goal: { accuracy: 0.75, mode: 'playalong', minTempo: 0.5 },
            },
          ],
          recap: [
            {
              id: 'beat',
              kind: 'quiz',
              quiz: {
                question: 'In 4/4 we count 1 2 3 4. Each count is a…',
                options: ['beat', 'chord', 'key'],
                answer: 0,
                explain: 'Each count is one beat, and four beats make a bar.',
              },
            },
            {
              id: 'beats-in-bar',
              kind: 'quiz',
              quiz: {
                question: 'In 4/4, how many beats are in each bar?',
                options: ['4', '3', '8'],
                answer: 0,
                explain: '4/4 means four beats in every bar: count 1 2 3 4.',
              },
            },
          ],
        },
        {
          id: 'fs-first-play-along',
          title: 'Your first play-along',
          level: 1,
          minutes: 8,
          summary: 'C, G, A minor and F with a band — the loop behind hundreds of songs.',
          knownIf: { pathSteps: ['pop-whole-c'] },
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'Four chords, hundreds of songs',
              text: [
                'C, G, A minor, F — the loop behind hundreds of songs. C is the home chord: the loop starts there and feels settled when it comes back round to C. Lit keys show what to press now.',
                'First the music waits for you. Then you keep up with the band.',
              ],
              chords: ['C', 'G', 'Am', 'F'],
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'At your own pace',
              text: 'Wait for me: the music waits until you play each chord.',
              chart: AXIS_C,
              styleId: 'whole',
              hands: 'right',
              goal: { accuracy: 0.8, mode: 'wait' },
            },
            {
              id: 'pr2',
              kind: 'practice',
              title: 'With the band',
              text: 'Play along: the band keeps going, so keep up as best you can. Missed one? Just catch the next chord.',
              chart: AXIS_C,
              styleId: 'whole',
              hands: 'right',
              goal: { accuracy: 0.8, mode: 'playalong', minTempo: 0.6 },
            },
          ],
          recap: [
            {
              id: 'four-chords',
              kind: 'play',
              play: {
                prompt: 'Play C, G, A minor and F, one after another.',
                target: { kind: 'sequence', items: [{ chord: 'C' }, { chord: 'G' }, { chord: 'Am' }, { chord: 'F' }] },
                show: 'none',
              },
            },
            {
              id: 'home-chord',
              kind: 'quiz',
              quiz: {
                question: 'Which chord feels like home in C G Am F?',
                options: ['C', 'G', 'Am'],
                answer: 0,
                explain: 'The loop starts on C and feels settled when it gets back to C, so C is home.',
              },
            },
          ],
        },
        {
          id: 'fs-two-hands',
          title: 'Two hands together',
          level: 1,
          minutes: 8,
          summary: 'Add a low note in your left hand under each chord.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'A low note for the left hand',
              text: [
                "Your left hand plays just the chord's letter, low down: for C a low C, for Am a low A.",
                'Use your left little finger, and let the right hand keep doing what it already knows.',
              ],
              diagram: { from: 'C3', to: 'C4', keys: [{ note: 'C3', label: '5' }] },
            },
            {
              id: 'pr1',
              kind: 'practice',
              title: 'Left hand alone',
              text: 'Left hand only: one low note for each chord.',
              chart: AXIS_C,
              styleId: 'whole',
              hands: 'left',
              lhSimple: true,
              goal: { accuracy: 0.8, mode: 'wait' },
            },
            {
              id: 'pr2',
              kind: 'practice',
              title: 'Both hands',
              text: 'Now both hands: a low note in the left, the chord in the right.',
              chart: AXIS_C,
              styleId: 'whole',
              hands: 'both',
              lhSimple: true,
              goal: { accuracy: 0.75, mode: 'wait' },
            },
            {
              id: 'pr3',
              kind: 'practice',
              title: 'Both hands with the band',
              optional: true,
              text: 'A stretch: both hands, and the band keeps going.',
              chart: AXIS_C,
              styleId: 'whole',
              hands: 'both',
              lhSimple: true,
              goal: { accuracy: 0.75, mode: 'playalong', minTempo: 0.6 },
            },
          ],
          recap: [
            {
              id: 'left-for-c',
              kind: 'quiz',
              quiz: {
                question: 'With C in your right hand, the left hand plays…',
                options: ['a low C', 'a low G', 'nothing'],
                answer: 0,
                explain: "The left hand plays the chord's letter, low down.",
              },
            },
            {
              id: 'left-for-am',
              kind: 'quiz',
              quiz: {
                question: 'For A minor, the left hand plays a low…',
                options: ['A', 'C', 'E'],
                answer: 0,
                explain: 'A minor is named after A, so the left hand plays a low A.',
              },
            },
          ],
        },
        {
          id: 'fs-chord-names',
          title: 'Reading chord names',
          level: 1,
          minutes: 6,
          summary: 'What the letters, m, 7 and the slash in a chord name mean.',
          steps: [
            {
              id: 'r1',
              kind: 'read',
              title: 'What a chord name says',
              text: [
                "The letter is the root — the note the chord is named after. 'm' means minor: Am. '7' adds a 7th: G7. 'sus' and 'add' are colours. A slash, like G/B, means play B as the lowest note.",
              ],
              chords: ['Am', 'G7', 'Csus4', 'G/B'],
            },
            {
              id: 'r2',
              kind: 'read',
              title: 'D minor and E minor',
              text: ['Dm is D F A and Em is E G B — the same skip-one shape, one and two white keys up from C.'],
              diagram: {
                from: 'C4',
                to: 'B4',
                keys: [
                  { note: 'D4', label: 'D' },
                  { note: 'F4', label: 'F' },
                  { note: 'A4', label: 'A' },
                ],
              },
              chords: ['Dm', 'Em'],
            },
            {
              id: 'p1',
              kind: 'play',
              title: 'D minor',
              play: {
                prompt: 'Play a D minor chord: D, F and A.',
                target: { kind: 'chord', chord: 'Dm' },
                show: 'hint',
                hints: ['The skip-one shape, starting on D', 'D, F and A'],
              },
            },
            {
              id: 'q1',
              kind: 'quiz',
              title: 'Am',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Am means…',
                  options: ['A minor', 'A major', 'A with an extra note'],
                  answer: 0,
                  explain: "A small 'm' after the letter means minor.",
                },
              },
            },
            {
              id: 'q2',
              kind: 'quiz',
              title: 'The slash',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'In G/B, which note is lowest?',
                  options: ['B', 'G', 'D'],
                  answer: 0,
                  explain: 'The letter after the slash is the lowest note.',
                },
              },
            },
            {
              id: 'q3',
              kind: 'quiz',
              title: 'Major or minor?',
              quiz: {
                type: 'fixed',
                spec: {
                  question: 'Which chord is major?',
                  options: ['F', 'Fm', 'Dm'],
                  answer: 0,
                  explain: "No 'm' means major, so plain F is the major one.",
                },
              },
            },
          ],
          recap: [
            {
              id: 'm-means',
              kind: 'quiz',
              quiz: {
                question: "The 'm' in Am means…",
                options: ['minor', 'major', 'middle'],
                answer: 0,
                explain: "A small 'm' after the letter means minor.",
              },
            },
            {
              id: 'slash-bass',
              kind: 'quiz',
              quiz: {
                question: 'In C/E, which note is lowest?',
                options: ['E', 'C', 'G'],
                answer: 0,
                explain: 'The letter after the slash is the lowest note, so E.',
              },
            },
          ],
        },
      ],
    },
  ],
};
