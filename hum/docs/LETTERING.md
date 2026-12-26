# The words are in the picture

A drawn song has no subtitles. Its words are things in the place: painted on the wall, lit in a window, wet on
the road, hung on the line. This is the contract for how that works, and for the order a song is made in.

## The one rule everything rests on
**A drawing never contains a word. It contains places for words.** A set has `surfaces` (format.ts), the board
says which line goes on which (`board.words`, by line number, never by text), the style has a `hand` (its own
alphabet). The words are laid out and written at play time from the lyrics and their times. So a line that was
timed wrong, misheard or changed costs nothing: nothing is drawn again. The drawing is the dear part (minutes
and tokens); the words are free.

## The order: everything cheap first
Each stage ends with something to look at or listen to, and the next, dearer one starts only from a yes.

| | stage | Claude | what must be true before going on |
|---|---|---|---|
| 1 | **Listen**: words and times, checked against the sound | none | the timing is checked (automatic score, and a person's ear when it is unsure) and locked |
| 2 | **Read**: what the song is about, what each line can be seen as | one call, text | the brief |
| 3 | **Directions**: three ideas, each with where the words live in it | text, one key picture each | one is picked |
| 4 | **Rough cut**: the whole song in grey blocks, with the real words, times, camera and sound | one small call | the person has watched it; every line passes the free checks in all three shapes |
| 5 | **One place**, finished | one drawing | it is liked |
| 6 | **The rest**, side by side | a drawing each | free checks pass; Claude looks again only at what failed them |

What was right before stays: every stage is saved on its own, and changing one thing redoes only what rests on it.

## Making a direction fit the song
The words come first. Read all of them, find the four to eight lines that carry the song, and ask of each: what is
this written on, by whom, with what, and what happens to it after? The world is whatever answers all of those at
once. Test: with the sound off and the words removed, is something obviously missing from the picture? If not, the
words are laid on top and the direction is wrong. A story that runs beside the song without needing its lines is
wrong too, however pretty.

## Writing
- Letters are painted by the same painter with the style's paints (`Shape[]`, in writing order). Each letter of the
  hand is painted once in two or three versions; every word in the song is copies of those.
- `written`: the strokes of a letter appear in order (the painter's `info` texture knows when each bit was laid) over
  the time its word is sung. A word starts on its own time and is whole by the end of it, never later than 0.6 s after.
- A quad in perspective: each letter gets the affine nearest to the quad's own perspective at its spot, so a line on a
  wall going away gets smaller letter by letter. No shader changes for it.
- Depth, air, soft focus, what stands in front, the paper and the finish over everything: all as for any item.
- `leave: 'stays'`: lines pile up on a surface and the picture fills with the song. When a new line needs the room of
  an old one, the old one goes under paint in the surface's own colour ('covered') or as its `leave` says.
- Same song time, same frame: scrubbing, looping and exporting agree.

## Being read (free checks, letters/check.ts)
For every staged line, in 16:9, 9:16 and 1:1, while it is sung and 0.4 s after:
- at least 97% of its letters are inside the frame, and at most 8% behind something;
- a small letter is at least 2.6% of the frame's short side high (a line's words that count: 4%);
- contrast against what is really under it is at least 3 : 1;
- the camera does not cut inside a line, and moves less than 6% of the frame a second over it;
- it is not on screen at the same time as another line in the same place.
Each failure names the line number, the shape, the number and what would mend it. What can be mended without
Claude is (another colour of the surface's, more rows, the shot moved or a reading shot made).

## The edit
The camera follows the words: while a line is sung, only shots that can read its surface may be on. If none can in this
shape of frame, a shot is made that holds the surface with room round it. Cuts fall between lines. Parts without words
are free as before (`toldBy` in shots.ts).

## Without words in it
A set without surfaces, a line that isn't staged, a world made before this: the small subtitle, as before.

## Who owns what
`src/painted/format.ts` and this file are the contract: change them only through the lead.

## Files and who writes them (one owner each; types meet in src/painted/letters/types.ts)
| part | files |
|---|---|
| hands | `src/painted/letters/hands/**` |
| writing | `src/painted/letters/{layout,lines}.ts`, `src/painted/stage/**`, `src/render/lyricLayer.ts` (no subtitle for a line that is staged), `src/painted/{scenes,direct}.ts` as needed |
| reading | `src/painted/letters/{reads,edit,check,cover,mend,sheet}.ts`, `src/painted/shots.ts`, `src/painted/look.ts` |
| listening | `src/audio/**`, `src/state/tracks.ts`, `src/state/words.ts`, `src/ui/words/**` |
| asking | `server/painted/**`, `server/steps/painted.ts`, `src/painted/{clean,rough,make,keep,draw,ask}.ts`, `src/ui/painted/**`, `src/dev/paintedFake.ts` |
| by hand | `.claude/skills/hum/**`, `tools/draw-song/**` |

## Rough cut
`RoughSet` (format.ts) is a place in a few flat shapes, with its real `surfaces` and `shots`. `roughSet(r, style)` in
`src/painted/rough.ts` turns it into an ordinary `PaintedSet`, so it plays, exports and is checked like any other. The
finished drawing is told to keep the surfaces and shots: what was approved in the rough cut is what comes out.
