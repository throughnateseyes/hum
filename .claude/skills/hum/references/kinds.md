# Any kind of music

A song doesn't need a story with people in it. Read this after the research and before the three ideas. It says what can carry a film for this kind of music, and which tools do it.

It is a way of thinking, not a list of looks. **There is no "look for hip-hop".** Two songs of one kind get two worlds. What the kind decides is how much happens in a second, how the words can be read, and who or what is worth watching.

## Four questions, before any idea

1. **What carries it?** A story; a dance; a machine; a place that changes; a creature; a pattern that grows; one thing that gets worse. Choose from what the music *does*: a song that goes round wants something that adds up each time, a song with a drop wants something that is held back and let go.
2. **How many words a second?** Count them in `song.js`. Under 2: each word can be a thing (`cut`). 2 to 4: a row at a time. Over 4: groups in one place that hand over (`phrases`). None: the film has to be worth watching with no words at all.
3. **What moves on what?** Give each layer of the music one thing. The beat moves something on; the bar changes the picture; the phrase changes the place; energy sets the speed; the drop changes the rules.
4. **What would everybody do?** Write it down and don't do it. Then look at the last film you made, and leave its material, light and size of things too.

## Kind by kind

| Music | What can carry it | Words | Movement and cuts | Not |
|---|---|---|---|---|
| **Dance, house, techno** | A machine, a pattern or a crowd that gains one thing every 8 bars | Few: one big thing each, back changed | One long move, cuts on the first of a bar, then none for a while | Equalizer bars, tunnels, everything throbbing |
| **Drops: dubstep, trap, EDM** | Something kept in (pressure, dark, height, a crowd that waits), then let go | Before the drop; none over it | `build` drives it; half a beat of nothing; the drop shows what was hidden, at another size | A flash and a shake instead of an event |
| **Hip-hop** | A place with a hundred things in it that answer the lines; the one who speaks | `phrases` on something that can change: shutters, a departure board, crates, shop signs | Cut on the first of a bar, from another side; the word surface stays readable in each | Money, cars, chains; words all over the picture |
| **Rock, metal** | Weight: something huge that is pulled, forged, broken, climbed | Heavy letters that are part of the load | Blows land (`strike`), the camera is hit now and then (`jolt`) | Flames, skulls, a band on a stage |
| **Punk** | One rude idea, made by hand, that gets out of hand | A poster each, slammed (`block`, `handover`) | Moved twelve times a second; cuts every 4 to 8 beats | Ransom notes, safety pins |
| **Pop with a hook** | The hook is a place we come back to, bigger each time | The hook as a thing: blown up, floated, danced, seen from above | A move per hook, the same in every chorus, more people each time | The same shot for each chorus |
| **R&B, soul** | Two people, or one and a room; skin, cloth, late light | Low and slow, on something near a body | Off the beat a little: `off: 0.1`; long shots, small moves | Purple light, silk, candles |
| **Country, folk** | Work, weather, a road, a thing that was handed down | Made by the same hands: burnt, stitched, painted | Follow the hands and the feet; a cut a phrase | Sunset, hat, guitar on a porch |
| **Jazz** | Someone thinking aloud: each player a thing with its own way of moving | Loose, late, crooked | Take turns with the solos (`NOTES`), don't count bars | Smoke, a saxophone's silhouette |
| **Classical, film music** | One long change: a coast, a building, a year. A creature that is built | None | The phrase is the shot, 10 to 30 s; `energy` over 4 s sets light and speed | Particles, galaxies, notes in the air |
| **Ambient, lo-fi** | A place where something small happens and is gone | None, or a few | One camera; tides, breath, a bar long | A loop where nothing happens |
| **Children's songs** | A game with a rule one can see by the second verse | Big, plain, one at a time, on what is named | Count along; what is sung is done at once | Rainbows, sparkles, big eyes on everything |
| **Musical theatre, duets** | Two sides that want something; a set that moves | A side, a colour and a letter for each voice | The one who sings has the picture; `voice` for who is on | Curtain, spotlight |
| **Latin, Afrobeats, amapiano** | Feet and hips, a street or a kitchen where everybody joins in | On what people carry or wear, in their own language | Weight is on the off-beats: `counts` with `snap` 0.7 and little `weight`; `basic` is a beginning | Palms, carnival feathers |
| **K-pop, dance pop** | A dance that is one picture from the front and another from above | Two alphabets as one set (`solid` takes any font) | The hook has a move for a word; sets change on the cut; the line swaps places | Neon alleys, hearts |
| **Very long** (over 6 min) | A road or a day: chapters, each a place of its own | Rows; rest where the song does | 3 to 5 places come back changed; longer shots, not more | The same loop for minutes |
| **Very short** (under 1 min) | One idea, one place, one turn | Few and big | 5 to 9 shots, or a single one | An intro |

Most songs are two of these. Take the first column from one and the words from the other.

## Tools

All in `hum-world/<name>`. Everything is a function of `t`, so it is the same every time.

### The music as movement: `hum-world/music`

```js
import { beat, timeOf, every, moved, rock, dip, strike, hit, ring, run, energy, build, DROPS, NOTES, CHORDS, which } from 'hum-world/music';
wheel.rotation.z = moved(t, 1) * Math.PI / 6;          // a notch on each beat, and rest between
lamp.rotation.z = 0.2 * ring(HITS.snare, t);           // knocked, and swinging after it
hammer.position.y = strike(every(4), t);               // comes down exactly on each bar
const road = run((x) => 2 + 8 * energy(x));            // metres gone by at t: faster where it is louder
gauge.rotation.z = -2 * build(t);                      // up to the next drop, then 0
```

- `beat(t)` counts beats since the first bar, in between too; `timeOf(16)` is when beat 16 is: **write shots and cuts in beats**, `from: timeOf(16)`, `to: timeOf(32)`.
- `every(2, 1)`: times of beats 2 and 4. `HITS.kick`, `.snare`, `.hat`: what was heard. Under a deep wobbling bass use `every`.
- `rock(t, 2)` to and fro over 2 beats; `dip(t)` weight on the beat, as in knees. `energy(t, 4)` evened out over seconds; `low`, `mid`, `high` the same for a part of the sound.
- `NOTES.lead`, `.bass`: `{ t, end, midi, v }`. `CHORDS`: `{ t, name }`. `which(times, t)`: which one it is, how long ago. For wordless music these *are* the script: a piece for a note, a wave for a chord.
- `again(line)`: the how-manieth time this line is sung. `voice(t)`: somebody is singing now.
- An older job knows only tempo and parts. Then there are no `NOTES` and `HITS` follow the count.

**Nothing may only throb.** A thing that swells on each beat says "music" and nothing else. Let a beat move something *on*: a step, a tooth, a turn, a brick. At most one thing in a picture is struck.

**A drop is an event.** Take away for 8 bars (light, room, height). Half a beat of nothing before it. On it, a new picture: another size, another colour, what was there all along. Then leave it alone for two bars.

### Words at speed: `hum-world/words`

```js
import { face, solid, phrases, block, handover } from 'hum-world/words';
import url from '@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2';
await face('Oswald V', url);                           // at the top of shots.js; installed fonts need nothing
const font = { font: 'Oswald V', weight: 700, caps: true, deep: 0.2, mat: ink };
handover(phrases([4, 5]), (g) => block(g, { w: 4.4, h: 1.7, y: 1.6, z: -1, ...font }), { way: 'slam', go: 0.1 });
```

- `solid(row, { em, font, weight, deep, edge, puff, mat, by })`: letters of **any font and any alphabet** as things, used like `cut`. `puff: 1` blows them up like a balloon. `by: 'word'` for Arabic, Devanagari and joined writing. Look at one word large first: are these the right letters?
- `phrases(lines, { most, chars, least, early })`: groups broken where the voice pauses, each with `from` and `to`. If one breaks badly, make it by hand with `part(group, a, b)`.
- `block`: a group as a poster in a fixed rectangle, so the eye stays where it is. `handover`: `push`, `turn`, `slam`, `cut`, or a way of your own.
- **The rule for fast words:** one place for all of them, 2 to 4 words, at least 0.6 s, no longer than 18 letters, letters over 60 px of 1080, a plain ground. The whole group may stand there when its first word is sung (`early` 0.05 to 0.2 s), and each word moves a little as it is said. This is the one exception to "nothing shows early".
- Better than a poster: something in the world that can turn, slide, fall over or be refilled, one letter in each part. Two sides are enough: while one is read, the other is changed.

### Bodies that dance: `hum-world/dancing`

```js
import { troupe, clothed, dance, counts, own } from 'hum-world/dancing';
troupe({ n: 24, look: clothed({ top: ['#ffc21a', '#ffffff'], sleeves: 'short' }), at: (i) => [(i % 8) - 3.5, 0, -Math.floor(i / 8)],
  size: (i) => own(i).size, pose: (i, t) => dance('step', beat(t) - own(i).late) });
```

- Moves: `groove step point wave run clap low basic jump bang`. Better: write the song's own as a list of poses, one a count: `counts([pose, pose, mirror(pose), …], beat(t), { snap: 0.4, weight: 0.05 })`. A pose is described above `stand`.
- `troupe` is only bones. `clothed` is a plain look; give the song its own by hanging shapes on the bones (`look: { chest: [{ geo, mat }], … }`).
- `turn` may be a quaternion: they lie, float, hang. `wl`, `wr` in a pose put a hand at a point of the world (a rail, a drum, a string).
- A crowd isn't one body many times: `own(i)` for size and lateness, two or three moves, some who only stand and look. A troupe in step is the opposite: lateness 0, spacing exact, seen from the front or from above.
- For faces, fingers and things held near the camera take `person` from `hum-world/people`. Three or four of those at most.

### Animals, machines and things that come alive

- `knee(a, b, p, q, out)` bends a leg of two pieces; `gait(i, 4, metres, { way: 'trot' })` says where each foot is. Feet stand still while they are down: give both the same `run`.
- One simple thing brought to life (a chair, a crane, a kettle) says more than a whole creature. Keep what it is, give it weight and a will.
- An animal from many pieces: each piece knows its two ends at any time. Then it can be put together, breathe, open its wings and go.
- Moved by hand: `const by12 = (t) => Math.floor(t * 12 + 0.01) / 12`, for the things, not for the camera.

### Cameras: `hum-world/camera`

`cutting([[time, camera], …])` cuts inside one shot, so the place is built once. `whip(a, b, time)` a jerk of the head; `orbit(mid, { r, y, turn })`; `ride(points, metres)` along a way; `push(camera, k)` nearer; `held(camera, 0.05)` in somebody's hand; `jolt(camera, times)` for the few heavy blows.

- Cut **on** the first beat of a bar, never on every beat. 4 beats is a fast cut, 8 is normal; under 1.2 s nobody reads a word.
- After a cut the words are at the same height as before, or the next group begins on the cut.
- Move the camera or the crowd, not both. Whip only between places the viewer knows.

### Places and patterns: `hum-world/growing`

`sprouting(list, geometry, mat)` many things that each come at their time; `drawn(rope, k)` a line that draws itself; `sheet({ w, d, at }, height, mat, colour)` water, cloth, sand; `passing(n, gap, metres, make)` a road without end; `along(curve, metres)` where something on a way is; `spring(x)` how a thing arrives.

### Light and gloss

- Real sun: `moonK` 9 to 13, `domeK` 2.5 to 3.5, `domeC` a pale blue. Hard flash: `moon` near the camera, white.
- Metal, lacquer, water, plastic need something to mirror: `C.scene.environment = surround({ top, side, foot, suns: [[turn, height, size, strength, colour]] })`, `C.scene.environmentIntensity` 0.2 to 0.8.
- Dark isn't black: a little light from behind, or the shape is lost. What glows is `lit` and needs a `C.bulbs` beside it.

## No words, no people

- Say in one sentence what is different at the end. If that is hard, there is no film yet.
- Someone to be with all the same: a boat, a lamp, a bird, a stone. It wants something, or something happens to it.
- Follow the music's own order: parts are places, phrases are shots, chords are waves, notes are pieces. A viewer can't name it, but sees that it fits.
- The quiet film needs the best surfaces, since one has time to look. Cut half as often as you think.
- Change something of size each 20 to 30 seconds: light, distance, what is known.

## Two voices, many languages

- Two voices: a side, a material and a way of writing for each. Together they share a row. Hum doesn't say who sings; ask, or look the song up.
- Write what is sung in its own alphabet. Don't add a translation unless asked: let the picture say it.
- Two alphabets in a line: one weight, one material, the same height to the eye (Hangul and Kanji look larger, so take `em` a little down).
