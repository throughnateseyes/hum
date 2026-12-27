# The stops: what is shown, what is asked

Show files with the chat's file tool (`SendUserFile`, `display: "render"`). Is there none: give the full path, and `open "<path>"` on a Mac. A stop is one message: the picture or video, two or three sentences, ONE question. Then end the turn. The `(small).mp4` files stay under 25 MB so that they can be sent; for the full one name its folder.

## The words

`start` prints a verdict. Say it in your own words, with line numbers.

| It says | Do |
|---|---|
| checked and locked | One line: "The words are in time." Go on, no question. |
| some places to be heard | `draw listen "<song>"` in the background: a window opens with a sing-along of just those places. Say beforehand: "A window opens with 3 places; press *Sounds right*, or tap the words as they are sung." It closes by itself. |
| the same, and the user isn't at the computer or prefers the chat | `draw listen "<song>" --clips`, send `words/listen.mp4`, ask: "Does each word light up as it is sung? Say it by number, like *12 late, 14 fine*." Enter it: `draw words "<song>" 12 late 0.3 14 ok`. Can't they say how much? Begin with 0.3 and send that line again (`--lines 12`). |
| WRONG WORDS | Ask for the right ones as text or a file; `draw words "<song>" --text <file>`. |
| none found | Ask: "Is it instrumental, or do you have the words?" |

`late` = the word lights up after it is sung.

Tell the user this once: where words come timed only line by line, one wrong line can slip through the check. Watching the rough cut with sound is what catches it.

## Three ideas

Send the sheet. For each idea: its name, what the world is made of and why this song, what happens, how the words come into it. One sentence each. Ask: **"Which one, and is there anything you'd add?"** None is right: ask what is missing, make one more.

## The rough film

Say what it is: the real film, small and a bit grainy; the finished one is the same, sharper. Name the two or three things you'll mend anyway. Ask: **"Watch it once with sound: what should be different?"** and tell them once how to say it best: the time, what is wrong, what instead. A word out of time: `draw words "<song>" 12 late 0.3`, then `draw world "<song>" song`, then `rough` again.

## The finished film

Before it: how long, and that the computer must stay on. After it: where the file is, the small version in the chat, what you would still change. No question unless there is one.
