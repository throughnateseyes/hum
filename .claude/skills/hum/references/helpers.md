# Subagents: briefs, order, cost

## The brief

`ask` has written everything a step needs. Don't retell it; every retelling loses something. The prompt is:

> Read `<path of the ask file>` and do what it says, to the end, with its check. Look at the pictures it makes with Read, and be a hard critic.
> It is one place of a drawn music video. What matters most in this one: `<one or two sentences of yours: what it is in the story, what the last place got wrong>`.
> No words of the song in your answer: lines by number.

- `model: "opus"`. `"sonnet"` is enough for a simple cast member (a dog, a lamp, a bird). Never Fable, never left out, no `fork` when this chat is on Fable.
- `effort`: what `ask` printed for the step.
- All of one kind in ONE message, so that they run side by side: three directions; all the cast; then places, three or four at a time.
- They run `take` themselves and wait for each other's turn. You needn't.
- A redo goes to a fresh subagent, with a new `ask --note "…"`: the note says what is wrong and what must stay.

`ask` prints two files for these steps: `…-all.md` is the same for each (who you are, how to draw, the form), the other is the request. The ask file sends its reader to the shared one first. Part of it may come from the cache when they start close together; don't count on it.

## The order that matters

1. Cast before the places they are in. `ask … place` says when somebody is missing.
2. The first place alone, then the user's yes, then the rest: the others are told to look like it.
3. `ask` for a place after everything it rests on has been taken. An older ask file is out of date: ask again.

When one of the cast comes back: `draw look "<song>" cast <id>` paints it large, from far off, and over a few seconds of the song. When a place comes back: `draw status "<song>"`, look at its sheet yourself, note its cost (`draw cost "<song>" place road 61k`: the number the agent's result gives). One that stopped half way: its answer file is probably there; `draw take` it.

## What it costs

There is no bill beyond the Claude plan. On a real song, Hum's own run wrote about: research 11k tokens, a direction 38k, board 12k, rough cut 13k, a cast member 21k, a place 58k, a change 12k. A song with six places and two in the cast is about 550k. That is what is *written*. The number a subagent's result gives counts everything it read too, over and over, and is about ten times as big: on "Kept by a Bird" 370k a direction and 290k a cast member. Use that kind of number when telling the user what a subagent took, and never add the two kinds.

Say the size before the first direction ("about a dozen subagents, some millions of tokens as the plan counts them; the directions come first, you can stop there"). If the plan's limit is reached, the job waits: say so, and go on later with `draw status`.
