# Design notes

Hum asks one question: what does this song feel like, and what is that feeling made of? These notes
are the decisions behind how it answers, and why. How each part is built is in the
[full guide](../README.md#how-its-built).

## 1. One feeling, many looks

**Problem.** A video made of many looks can feel like flipping channels. Each look listens to the music
on its own, so a cut from a garden to a city at night breaks more than the picture. It breaks the
weather, the light, how big the moment feels, all at once.

**Decision.** Every look reads one shared state, called **Feel**, instead of making up its own:

- **intensity**: how big this part of the song is
- **tension**: winding up
- **release**: the afterglow after a drop lands, fading over about ten seconds
- **warmth**: cold and dark to warm and bright

Feel also carries a small world that belongs to the stage, not to any one look: which way the wind
blows, how hard it gusts, and a time of day that runs from dawn to dusk across the song.

**Why.** A cut should change the picture, not the world. When the wind keeps blowing the same way and
the light keeps falling from the same side, many looks read as one place, and the video reads as one
film. With Song colours on, every look's palette is also turned toward the song's key while keeping
each colour's lightness, so looks that were drawn apart still belong together.

*In the code:* `src/core/feel.ts`, `src/core/songPalette.ts`

## 2. Anticipation, not reaction

**Problem.** Most music visuals react. The kick hits, then the picture jumps. But a lot of what a song
feels like happens before the hit: the build, the held breath, the moment before everything lands.

**Decision.** Hum listens in two ways. Live listening says what is sounding now: six frequency bands,
the kick, snare and hats, where the beat is. A full analysis, run once in the background when the song
loads, knows the shape of the whole song: its parts, its drops and how big they are, its chords and
key. Because the analysis knows a drop is coming, tension starts to rise in the seconds before it, and
a look can wind up instead of only reacting.

**Why.** That's the difference between a picture that follows the music and one that understands it.
The fountains are the clearest case. They hold back through the build and fire all at once on the
drop. The harmony counts too: a chord far from home adds tension, coming home gives a soft release, and
a last chorus lifted up a key brightens the warmth.

*In the code:* `src/audio/engine.ts` (live), `src/audio/analysis.worker.ts` and `src/audio/harmony.ts` (the analysis)

## 3. A motion language of twelve moments

**Problem.** Videos made from someone's own footage need more than looks. Each part of the song needs
a way of moving: how fast the picture runs, what the camera does, how often it cuts and how.

**Decision.** Twelve named moments, each one a recipe for speed, camera, cutting and transitions:

| Moment | What it does |
|---|---|
| Ache | one long shot, slowing down, a slow push in on the subject |
| Hush | a still, very slow picture held back, almost no cuts |
| Held breath | the beat before a drop: time slows until it all but stops, pushing in |
| Lift | a build opening up: the picture speeds up and pulls back as it goes |
| Rush | fast short shots that jump on the kick and speed into the cut |
| Release | a burst off the hit that opens out wide |
| Float | an even slow drift sideways with soft changes |
| Fury | very short shots, hard kicks, jolts, broken picture |
| Glow | steady picture, gentle push, soft dissolves |
| Drift | natural speed, easy sideways travel, plain picture |
| Reveal | starts close on the subject and pulls back to show it |
| Aftermath | the picture runs down to a stop and settles |

**Why.** Names give the system a vocabulary. They're something a person, or Claude, can choose
between and talk about, and something each style can declare it serves. The recipe behind each name
is worked out in code, so a moment moves the same way every time it's chosen.

*In the code:* `src/moments/list.ts`, `src/moments/recipes.ts`

## 4. Claude chooses, the code moves

**Problem.** An AI can judge what a song is about. It's much worse at timing frames, and it's slow,
costs money and can be wrong. If it owns the motion, the motion becomes unpredictable.

**Decision.** Claude reads and chooses. The code moves. Claude gets a written summary of the song
(never the audio) and a catalogue of looks, each with notes on the parts of a song it suits, the energy
it feels right at, and what it pairs or clashes with. It reads each sung line for its emotion and the
word that carries it, picks a moment for each part, and plans which look goes where. Everything that
moves on screen (speed, camera, the exact frame of a cut) is worked out by code from those choices and
from the music.

**Why.** Judgment goes where AI is strong, and craft stays where it can be controlled and repeated.
It also means Hum works without AI: an offline planner and a small word list make the same kinds of
choices, more plainly, so the site never breaks when the AI is off or out of budget. And the person
stays in charge. The Breakdown view (`B`) shows what Hum heard and felt on a timeline, every shot can
be changed by hand, and Like and Skip teach it a taste that shapes every later pick.

*In the code:* `src/director/`, `server/`, `src/state/taste.ts`

## 5. Words set the timing

**Problem.** Lyrics on screen usually sit on top of the picture like subtitles, cut off from it.

**Decision.** The words help decide the timing. The line-by-line feeling marks the words that matter,
and the picture can wait for them: a cut holds until the word lands, a build winds up to it. The lyric
style follows the song's mood, from soft fades to words that slam in. The words read what is under
them and get a halo when the picture behind is too busy, and other graphics step aside for them.

**Why.** In a song, the words are often where the feeling turns. Timing the picture to them is what
makes a video feel edited by someone who listened.

*In the code:* `src/feeling/`, `src/render/lyric*.ts`, `src/render/legibility.ts`

## 6. Things standing in the scene

**Problem.** Graphics laid over footage look pasted on. They don't belong to the place.

**Decision.** **Inside** reads how deep each part of a clip is, on the person's own computer, and
stands the words and shapes in the scene itself. People and cars pass in front of them, and lines can
follow the clip's own edges.

**Why.** Once a picture is treated as a place with depth instead of a flat image, graphics can live in
it. It's a small step toward seeing video as a world you can act in, not only a sheet of pixels.

*In the code:* `src/inside/`, `src/depth/`

## 7. Studying motion

Every look is judged by eye at its quiet part, its build and its drop. Two tools make that quick:

- **The solo page** (`/solo.html`) plays one look against a scripted 64-second test song (intro, verse,
  build, a drop at 0:32, a break, an outro), with no audio to load.
- **Contact sheets** (`scripts/look-shot.mjs`) render a look at the song's key moments as one image, so
  takes can be compared frame against frame.

Looks come in **families of takes**: one idea tried in a different setting or palette, like Laminar's
dusk garden, glass bolts, city night and acrylic. Trying several takes side by side is how an idea gets
tested before deciding which one to push.

The bar for every look, from the first brief: it should look good paused and silent, and you should feel
every hit when the music plays. Tasteful and editorial, not a rainbow visualiser.

## 8. The studio

The tool around the pictures follows the same idea of one clear thing at a time. The start screen is
one of Hum's own scenes, live and filling the window, and one question: What are you listening to? The
scene goes by the time of day (sun through leaves, an autumn avenue, clouds at sunset, a city or a wet
window at night) and plays quietly until a song is on its way: then it wakes, and the lights come up.
Loading is the same scene, lighting up as Hum listens, rather than a spinner.

Hum has no brand colour, mark or display face. Its name is the word in plain type, and its colour is the
scene's: the accent and a faint tint in the panels come from the look playing. What people should
remember is the picture.

Nothing
needs saving: every change is kept as it's made and can be undone. One click makes a whole video, and
everything after that is editing.

## What it doesn't do yet

- Chords are read as major or minor only, and busy, distorted mixes get them wrong more often than the key.
- With the microphone, Hum can't look ahead. Anticipation needs the whole song analysed first, so live
  input only reacts.
- There are no automated tests. Looks are checked by eye on contact sheets, and the app by using it.
