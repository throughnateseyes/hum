# Changing one thing

First find the smallest step that holds it. What is above it stays; what rests on it is made again.

| The user says | Do | What else is touched |
|---|---|---|
| "the light in the kitchen is too weak", "another coat" in one place | `draw ask S change kitchen --note "…"`, a subagent, `take S change kitchen` | nothing |
| "draw the kitchen again, quite different" | `draw ask S place kitchen --note "…"` (it keeps what isn't mentioned), or `--anew` (from the rough cut) | nothing |
| "she should have grey hair" | `draw ask S cast <id> --note "…"`, a subagent, `take S cast <id>` | her, in every place |
| "line 12 comes late" | `draw words S 12 late 0.3` | nothing: the words move, the drawing stays |
| "that happens out of the picture", "closer on her there" | `draw shot S kitchen <shot>` prints it; `--view left,top,width,height` (and `--end`, `--tall`, `--tall-end`) moves it; then `look S words kitchen` | nothing: only the camera |
| "line 12 should be on the window" | `draw back S rough`, then the rough cut and the places again. Dear once places are finished: say so first, and offer to write it larger or longer where it is | every place |
| "another direction" | `draw back S pick`, then `draw pick S p3` (or `direction p4 --note`) | everything after |
| "the story is wrong" | `draw back S board`, and say in one sentence what the new story is before you draw it | everything after |

(`S` = the song's name or job folder.)

- `draw back` keeps what was there in `earlier/`, and every answer that was taken is in `answers/kept/`. An older place back again: `draw take S place kitchen "<job>/answers/kept/place-kitchen.1.json"`.
- After a change, look at the place and at the ones before and after it in the song (`draw look S story`), then `draw film S --place kitchen --small`.
- `draw save S` writes only the videos that are out of date.
- Lines added or taken out after drawing has begun put the numbers out: that needs the board again. Small moves in time don't.
- Never change `state.json` or the `.hum` by hand.
