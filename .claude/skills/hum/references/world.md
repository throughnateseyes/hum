# Building a world: shots from code

Everything is in the job's `world/` folder: `song.js` (from Hum, don't edit), `plan.md`, `shots.js` and any files it imports.

```js
import { … } from 'hum-world';                       // the toolkit
export const SHOTS = [{ name: 'gate', from: 7.9, to: 11.2, make: gate }, …];  // no holes, first from 0, last to DURATION
```

A shot builds its scene from nothing and gives it back. It must come out the same every time: `rnd()` and `rr(a, b)`, never `Math.random()` or the clock; whatever moves is worked out from `t` (seconds of the song), never added up from the frame before.

```js
const gate = () => {
  begin(12);                                          // an empty scene; the number seeds rnd()
  box(8, 0.2, 6, earth, [0, -0.1, 0], C.scene);
  const W = cut(row(3), { em: 0.3, y: 0.4, z: 1, layers: () => [[0.15, clay]] });
  C.moves.push((t) => W.l.forEach((l) => { l.g.position.y = 0.3 * Math.exp(-6 * Math.max(0, t - l.at)); }));
  C.bulbs.push({ p: V(1, 2, 2), c: '#ffb061', k: 4 });
  return { ...C, light: { span: 6 }, cam: cam([[7.9, [0, 1.6, 8], [0, 0.8, 0], 30], [11.2, [0.4, 1.5, 7], [0, 0.8, 0], 30]]) };
};
```

Measures are metres; y is up; the camera looks along −z. People about 1.6 high read well.

## What there is

**Song** (`hum-world`): `LINES[n]` = `[[word, start, end], …]`, `BEAT`, `BPM`, `SECTIONS`, `DURATION`. For a fast song (over 120 bpm) let people move on every second beat.

**Stuff things are made of.** This is where the look comes from; make the song's own.
- `stuff({ color, roughness, metalness, sheen, sheenColor, clearcoat, transmission … }, { scale, bump, vary, stretch: [x,y,z], sparkle, glow })`: any material, with bumps and colour that vary over it. `scale` 5 = large blotches, 30 = fine grain; `stretch` makes grain or brushed streaks; `glow` 0.2 lets a thing shine a little by its own colour. Everything three.js's MeshPhysicalMaterial takes goes in the first part, `emissive` too, and can be changed in `C.moves`.
- `felt(colour)`, `wood(colour)`, `lit(colour, strength)` (glows, lights nothing: add a bulb).

**Shapes.** `box(w,h,d, mat, at, to, round)`, `ball(r, mat, at, to, [sx,sy,sz])`, `rope(points, r | u=>r, mat, to, { seg, closed })`, `lathe([[r,y]…], mat, at, to)`, `snowSlab(w,h,d)` (any pillow), `mesh(geometry, mat, at, to)` for whatever three.js has. `G(at, to)` a group. `curve(points)`.
- `fuzz(group, { per, len, w, wild }, root)`: short wool on everything below. `hairs(list, to)`: grass, fur, needles. `knit(f, across, along, size, colour, to)`: stitches laid on any surface.
- `bake(group)` melts what stands still into a few meshes: do it for every built thing, it makes filming several times faster. What moves inside needs `userData.live = true` first.
- `throwing(list, mat, geo)`: many little things thrown, each `{ p, v, r, at, g, life }`. Repeated things: `T.InstancedMesh`.
- `smooth(a, b, x)`, `noise(x, y, z)`, `V`, `col`, and all of three.js as `T`.

**Words.** `row(line, first, last)` takes words of a line with their times, counted from 0, the last one included (`check` counts them from 1). `em` is the height of a small letter: tall ones reach 1.6 `em`, tails hang 0.6 below, and a row is about 0.95 `em` wide per character (`width(text, 0.42, 0.95) * em` says exactly). `x` is the middle of the row, `y` the line it stands on. Then:
- `cut(row, { em, x, y, z, layers, gap, space, slant, to })`: letters as things. `layers: (word, letter) => [[thickness, material, dz, flatness], …]`. Gives `l`: one entry per letter, `{ g, c, n, at, end, x }`; move `g`.
- `lumpy(row, { mat, em … })` soft uneven letters (snow, dough, clay). `tin(row, { c, em … })` tin letters with bulbs that light on their word. `knitted(row, { em, pitch, put })` a band of stitches along any path.
- `written(row, { w, h, at, font, ink, paper })`: **any font and any alphabet**, on a sheet, word by word. The stroke letters know a–z, 0–9 and common marks; accents fall back to the plain letter.
- `walk(letter('a').s[0].p, step)`: the strokes as points, to lay out lamps, footprints, stones, birds along them.
- `shine(W, colour, k)` a light on each word as it is sung; `lamp(t, at)` how bright a bulb is.

**Light.** `C.bulbs.push({ p, c, k | live: t => k })`: as many as wanted. `k` falls with the square of the distance: about 4 × metres² lights a thing well (4 at 1 m, 60 at 4 m). The shot's `light`: `mid` and `span` (what the big shadow covers: keep it tight), `moon` direction, `moonC`, `moonK` (2.4), `domeC`, `domeK` (1.3) for the sky, `key: { p, c, k, j }` one flickering warm lamp, `bounce`, `front: true` lets the sky's light come only from the camera's side (rooms, walls close behind). Day: `moonK` 5, `domeK` 3 and light-coloured things; dark walls stay evening. A background: `C.scene.background = col(…)`; else it is black.
Also in what a shot returns: `ap` lens opening (0.07; 0.02 for much in focus, more for a tiny world), `ex` exposure, `fade: t => 0…1`.

**Camera.** `cam([[t, eye, lookAt, fov], …], { focus: point })`. Slow. One move a shot.

## People

`import { person, walk, blinks, blend, drop } from 'hum-world/people'`: jointed figures with fingers, a face and knitted things. Hands are one smooth skin and sleeves bend in a curve (`parts/people/skin.js`). If a film builds its own people, take `hand` and `sleeve` from there (`import { hand, sleeve } from 'hum-world/people'`): fingers and arms put together from straight pieces show their joints as balls.

```js
const her = person({ name: 'her', skin: '#c08a62', blush: '#c25f48', hair: ['#2e2220', '#3a2a25', '#271c1a'], coat: '#6f7f4a', legs: '#4c4a45', boot: '#3b2a22', scarf: ['#d58f7a', '#f1dfbd'], hem: 0.26 }, [0, 0, 0], { turn: 0.4, scale: 1.42 });
C.moves.push((t) => her.pose({ hip: [0, -0.04, 0], lean: 0.05, head: [0.1, -0.3, 0], face: { blink: blinks(t), look: [0.4, 0], brow: 0.6, mood: -0.4 },
  r: { p: her.world(0.12, 0.2, 0.3), open: 0.1, bend: [0.75, -0.8, -0.1] } }));   // no `l`: that arm hangs
```

- A look also takes `short: true` (hair), `beard`, `hat: ['bowler' | 'baker' | 'cap' | 'beret', colour]`. `plain: true` as an option for people far off. The pose is described above `person` in `parts/people/index.js`.
- `her.world(x, y, z)` is a point as her body sees it (y from the hip), `her.way(x, y, z)` a direction, `her.at.r` where her right hand is: put what she carries there, after `pose`.
- **Hands:** `p` is what is held, `axis` the way it runs, `open` 0 shut to 1 flat. A raised arm needs `p` in front of the body and `bend` mostly down, or the elbow goes through the chest.
- **Letting go:** `drop(her, 1, where, k, open)`. The fingers open first, then the hand leaves, then the body answers: a step back, a look. A hand that is simply off the rope looks broken.
- `walk(p, t, from, to, t0, t1)` gives a pose whose feet stay where they are put down; add hands to it.

## An example to learn from

`tools/draw-song/world/parts/felt-village/`: a house, firs, a lamp post, snow that words melt into (`sets.js`), and how a person and a dog are put together, walk and hug (`cast.js`). Borrow the way it's done, not the village.

## What went wrong before, so that it needn't again

- **Words over faces, hands or a busy pattern.** Leave them a calm, plain place with the opposite brightness. Pale letters need dark behind them, in every part of the word.
- **Words readable before they are sung**, or gone within half a second of the last one. Nothing of a word shows early; the line then stays 0.6 s or more.
- **The camera arrives after the word.** Whatever a word lands on is in the picture before it is sung.
- **Letters under 30 px of 1080.** Two rows are better than one long one. A line of over 28 letters always needs two.
- **Glossy things** (`roughness` or `clearcoatRoughness` under 0.25) show every lamp as a white dot, and a wall like that glares behind the words. Rough walls; gloss only on small things.
- **Dark rooms and dark faces.** Every face has a light of its own, in front and a little to the side. Look at the sheet from across the room: is it clear where to look?
- **Snow, rain, dust in front of words.** Fewer and smaller there, or behind them.
- **Washed-out panes and signs:** something `lit` above 3 turns white. Writing on it must be dark.
- **People leaving the frame while they walk.** The camera's keys follow the same formula they do.
- **Floating or sinking.** Feet at the ground's own height: `ground(x, z)`.
- **Backs of sets.** Look past the edges at both ends of the camera move for black holes, cut-off walls, things sticking through.
- **Words that come late.** A letter that pops, falls or turns in needs time before it can be read: begin about 0.2 s before the word is sung, so that it stands there on the word. Starting on the word looks half a second late.
- **Hands that bend like rubber.** Reaching up, into a cupboard, to the mouth: move the thing or the person until the elbow is bent and the wrist nearly straight. Then look at that second in small steps.
- **Hands through blankets, arms through shelves.** An arm comes over the edge of a thing or lies on it, never out of its middle. `check` finds it; name the things (`.name = 'the quilt'`) so that it can say what. Say what is meant with `fine(who, what, why)`.
- **Somebody who does a thing and then stands still.** Before it, a reason (a look); after it, the body goes on. Nobody is ever quite motionless.
- **Background people as cones and boxes.** They are people too: a few with something to carry or do, instead of a crowd.
- **The ends of moving parts.** Waves, wheels and belts run behind something solid at both ends, and never into what somebody stands on.
- **All shots alike.** Near and far take turns; one place never more than three times running; the chorus comes back changed each time.
- **Things that tell nothing.** Each shot has one thing that happens, on the word that matters.

## The commands

`draw world "<song>" …`: `still` (a picture of every shot), `still --shot a,b` (three of each), `still --at 12.5,13,14` (a sheet of these moments), `still --at 12.5 --big`, `check` (words, every frame moved into place without drawing it, and whether anything goes through anything: `selfcheck.md`), `look` (sheets of every hand and face from near, for a reviewer), `rough`, `rough --from 40 --to 60`, `full`. Pictures land in `world/stills/`, films in `films/`. A shot is filmed again when what it builds has changed; `--shot a` forces it. If a change to *movement* wasn't noticed, that is the way.
On an M4 laptop a two-minute song takes about 20 minutes rough, and about an hour at full quality.
