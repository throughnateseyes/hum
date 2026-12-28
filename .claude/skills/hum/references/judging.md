# Judging like an art director

Read every picture at full size. "It draws without faults" is the start. The bar: somebody would frame it, and it could only be from this song.

## Is it made for this song?

- Take the title and the words away. Could the picture belong to any other song? Then it is wallpaper. What is in it that only this song has: a thing, a place, a job, a time of day?
- The story follows what the song is about, not one pretty word in it. Hold it against the brief's reading, line by line for the lines that carry the song.
- The way it is drawn has a reason in the song. Not "gouache because it is nice".
- Worn out, send back: a silhouette on a hill, a couple against a sunset, starry night, hearts, floating petals, purple-teal gradients, flat smooth people, lyrics on a plain sign or a caption over the picture.

## Do the words do something in the world?

- What is each line written ON, by whom, with what? Chalk on a shutter, breath on glass, stitches in a coat. If you can lift the line off without leaving a hole, it is a sticker.
- Does something happen to it after: rubbed out, rained on, painted over, carried away?
- Is the writing this song's hand, and the same hand all through?
- Readable at arm's length on a phone, in the tall frame too, for as long as it is sung. `draw look … words` shows every line in all three shapes; red is wrong.

## With the sound off

Lay the small film out as stills and read them in order:

```bash
ffmpeg -v error -y -i "<film>.mp4" -vf "fps=1/3,scale=320:-1,tile=6x6" "<job>/pictures/strip-%d.jpg"
```

What is the story? Who wants what, what has changed at the end? If you can't tell, neither can anybody. (Not every film has a story: see below.) The chorus should be the biggest picture, the quiet part the emptiest, and the last picture should answer the first.

## A film without a story: fast, danced or wordless

- Say what it *does* in one sentence: "a house whose shutters say the verse", "something wakes on the drop". No sentence, no film.
- Take the beat away in your mind. Is something still going somewhere, or does it only throb?
- Lay sheets in small steps over the busiest second and over the drop. Can each group be read before it goes? Is the picture after the drop really another one?
- The hook, each time side by side: what is new?
- Dancers: feet on the ground, weight on one leg, nobody the twin of the next, and hands that don't go through anything.
- Beside your last film: another material, light, size and way of moving? If both would fit one poster, begin again.

## The picture itself

- Squint. One thing is seen first. The darkest dark is beside the lightest light there.
- Near, middle and far; something in front cut by the edge. Not everything in the middle, at one size.
- People stand on the ground, have weight, right proportions, and look at something.
- Few colours, one of them rare. Edges found and lost. No empty third, unless it is meant.
- Over the song something is seen to change; the sheet's numbers say how much (under 3% nobody sees).
- Cuts: near and far take turns, no two alike in a row.

## What to do with it

Say what is wrong as somebody would who has to mend it: where, what, what instead ("the lamp is as bright as the window: take the window down by half"), at most three things, and what must stay. Two rounds a place, then go on: a third rarely helps, a better place next to it does. Keep a list of what you let pass, and tell the user.
