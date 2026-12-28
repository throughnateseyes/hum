# AI director

You type a mood ("sad rain on a lonely night", "make it heavier") and get back a full preset (scene, effect chain, audio modulations and palette) or a brand-new GLSL scene.

## How it works

```
UI → direct(req)                      src/director/client.ts
       │  + buildCatalog()            src/director/catalog.ts  (scenes/effects/params/palettes/layers from the live registries)
       ▼
POST /api/director                    server/vitePlugin.ts (dev) · api/director.ts (Vercel)
       ▼
handleDirector(body, ip)              server/director.ts
       │  access code → rate limit → caps (prompt ≤ 600 chars, catalog ≤ 20 kB)
       ▼
Claude Messages API (plain fetch)     one tool per mode: make_preset | write_shader | plan_video
       ▼
{ preset | shader, note, source: 'claude' }
       ▼
validatePreset / validateShader       clamp numbers to ranges, drop unknown ids, fix hex colours,
                                      remap fx indices, cap counts, strip header redeclarations
```

- **Preset mode.** The system prompt is an art-director persona. It covers how music maps to visuals and what each layer means (sub is the low end you feel, kick/snare/hat are hit envelopes, energy/build/drop shape whole sections), plus the house taste and the catalog. Claude answers through the `make_preset` tool.
- **Shader mode.** Same persona, plus `SHADER_AUTHORING_GUIDE` (`src/scenes/shader/guide.ts`). Claude answers through `write_shader`. That is the first draft: `makeScene()` compiles it off to the side, has it mended when it doesn't, and looks at it (see [New scene checks its own work](#new-scene-checks-its-own-work)).
- **Plan mode.** For *Make a video*. The request carries the song's sections (label, group, time, energy) and the looks to choose from; a short director-of-music-videos prompt asks for one look per section through `plan_video` (same group → same look, contrast between verse and chorus, the strongest look on drops). `requestPlan()` keeps only known look ids, and `makeVideo()` (`src/state/plan.ts`) fills any gaps from the offline `localPlan()`, which is also used when Claude isn't reachable.
- **Structured output.** The current models (Sonnet 5.5, Opus 5.5) reject forced `tool_choice`. So the request offers exactly one tool with `tool_choice: auto` and tells Claude to call it. If no call comes back, the server asks once more.
- **Refusals.** With `claude-sonnet-5-5`, `claude-opus-5-5` and `claude-fable-5-x`, the server sends `fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta. A safety decline is then retried on a fallback model inside the same call.
- **Offline fallback.** `direct()` never throws for server trouble. It switches to `localDirect()` (keyword and mood heuristics, seeded from the prompt) on 501 (no key), 429 (rate limit), 403 (access code), network errors or output that fails validation. The reason goes at the start of `note`, and the response has `source: 'local'`. In offline shader mode, a built-in GLSL template is adapted to the prompt.

```ts
import { direct } from './director/client';
const res = await direct({ prompt, mode: 'preset', track, current }, { accessCode });
if (res.preset) applyPreset(res.preset);
toast(res.note);

// a new scene: drawn, checked, shown and improved on stage
import { makeScene } from './director/sceneLoop';
const made = await makeScene(prompt);
```

## Environment

| Var | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | The API backend (needed on a private hosted copy). In dev, with no key, the director uses your Claude subscription through the `claude` CLI instead. |
| `HUM_DIRECTOR` | auto | `cli` forces the subscription backend in dev, `api` forces the API key. Auto uses the key when there is one, otherwise the CLI. |
| `HUM_CLI_MODEL` | `claude-opus-5-6` | CLI backend: model for the big jobs (looks, new scenes, video plans). A short name or a full id. |
| `HUM_CLI_BEST_MODEL` | `claude-opus-5-6` | CLI backend: model for drawings. |
| `HUM_CLI_EDIT_MODEL` | `haiku` | CLI backend: model for small edits. `main` uses the big one. |
| `HUM_SCENE_ROUNDS` | `2` on the CLI, `0` with a key | How many times a new scene is looked at and redrawn (0 to 2). |
| `HUM_CLAUDE_BIN` | found automatically | Path to the `claude` binary if it isn't on PATH or in `~/.local/bin`. |
| `HUM_MODEL` | `claude-sonnet-5-5` | Model id. |
| `HUM_RATE_LIMIT` | `20` | Requests per IP per hour. `0` turns the limit off. |
| `HUM_ACCESS_CODE` | — | If set, a request must send a matching `accessCode`. |
| `HUM_EFFORT` | low (preset) / medium (shader) | Effort level, for models that support it. |
| `HUM_TIMEOUT_MS` | `120000` | Timeout for the call to Claude. The CLI backend waits 180 s, and 420 s for writing a scene, unless this is set. |
| `HUM_ALLOWED_ORIGIN` | — | CORS origins for `api/director.ts` (comma-separated, or `*`). |
| `ANTHROPIC_BASE_URL` | `https://api.anthropic.com` | Optional proxy or gateway. |

These variables are read on the server only. Never prefix them with `VITE_`, or Vite ships them to the browser.

## Local dev on your Claude subscription (no API key)

If Claude Code (`claude`) is installed and signed in on this machine, you don't need a key. Run
`npm run dev`: the terminal prints `hum director → your Claude subscription (claude CLI)` and the
Director's notes say **✦ Claude (your plan)**.

Under the hood, `server/cliDirector.ts` runs `claude -p --json-schema …` for each request. It runs
with no tools, no MCP servers and `--safe-mode`, so your own CLAUDE.md and plugins stay out of the
prompt, and with the API key removed from its environment so it bills your plan. Each call counts
toward your plan's usage limits. A look takes about 8–15 s and a shader about 20–40 s.

This backend only exists on the dev server. A subscription is for your own use, so a
hosted copy never uses it: that needs an API key of its own, paid for by whoever sets it.

If you see "the claude CLI isn't signed in", run `claude` once in Terminal and sign in.

## Local dev with an API key

1. `cp .env.example .env.local` and fill in `ANTHROPIC_API_KEY`.
2. Add the plugin in `vite.config.ts`: `plugins: [react(), directorDevPlugin()]` (`import { directorDevPlugin } from './server/vitePlugin'`).
3. Run `npm run dev`. The plugin reads env through `loadEnv`, so `.env.local` works.

## A private copy for a few friends (Vercel)

There is no public Hum. If you host a copy, it spends your API key, so keep it behind access codes.

1. Deploy the repo to Vercel. The static Vite build is served from `dist/`, and `api/director.ts` becomes the function at `/api/director` (Web `POST(request)` signature, Node runtime).
2. In Project → Settings → Environment Variables, set `ANTHROPIC_API_KEY` and `HUM_ACCESS_CODES` (one per person), plus `HUM_RATE_LIMIT` if you like.
3. Optional: give the function more time for shader requests:
   ```json
   { "functions": { "api/director.ts": { "maxDuration": 60 } } }
   ```
4. If you embed Hum in an iframe on another domain, it still calls its own `/api/director`, so no CORS setup is needed. Set `HUM_ALLOWED_ORIGIN` only when a page on a different origin calls the API directly.

### Keeping costs bounded

- **Per-IP limit.** `HUM_RATE_LIMIT` is an in-memory sliding window. On serverless it applies per warm instance, so treat it as a soft limit. For a hard cap, add a Vercel Firewall rate-limit rule on `/api/director`, or swap the `Map` in `server/director.ts` for Upstash or Vercel KV.
- **Access code.** Set `HUM_ACCESS_CODES` (or one shared `HUM_ACCESS_CODE`); with neither, anyone with the address can use your key. The UI should ask for the code and pass it as `direct(req, { accessCode })`. Don't bake the code into the bundle.
- **Input caps.** The server cuts prompts to 600 characters, the catalog to 20 kB and request bodies to 64 kB. Output is capped at 8k tokens for presets and 16k for shaders.
- **Spend limit.** Set a monthly spend limit on the API key in the Anthropic Console as a backstop.

## New scene checks its own work

Only the browser can draw, so the loop runs there (`src/director/sceneLoop.ts`) and asks the server one step at a time (`server/steps/scene.ts`):

1. **Draft.** `shader` mode. The reply carries `rounds`, how many looks the server allows (`HUM_SCENE_ROUNDS`).
2. **Try it.** `src/director/sceneSheet.ts` compiles it in a WebGL context of its own and draws it at up to eight moments of the loaded song (`songMoments.ts`: quiet, verse, the last instant before the biggest drop, on it, just after, full, the lull, the ending), heard from the song's samples the way a render hears them. With no song it uses a made-up minute. Code that doesn't compile, draws one flat colour everywhere, or takes over 30 ms a frame (16 on your subscription, while there are tries left) goes back through `sceneFix` with the reason: the compiler's errors with the scene's own line numbers and the lines themselves. Two tries on your subscription, one with an API key.
3. **Show it.** The first version that draws goes on stage.
4. **Look.** `sceneReview` gets one sheet (nine labelled pictures, the last in the other frame shape) with the code and what was measured on each picture: near black, burnt out, bare background, change from the picture before, movement to the next frame, cost. It says what a stranger would see, what costs the picture most, and either "good" or the whole scene again. A second round sees both versions and starts from the better one.
5. **Choose.** The last revision hasn't been looked at, so `sceneJudge` picks between it and the best before it, without being told which is newer.

Every version that draws is kept, so it never ends up worse: a timeout, a failed fix or a revision that lost leaves the best one on. "Keep this one" stops it with what is on screen. The versions can be compared in the chat until the page is closed. A version takes over on stage without a gap: the scene keeps its id, and `scenes/custom.ts` compiles the new code in the background first.

The sheet shows the scene bare. On stage the video's finish (film, hand-drawn…) lies over it, which the reviewer isn't told.

A written shader is text from outside. It is only ever given to the GLSL compiler, after `validateShader`.

| Step | Model | Effort | CLI wait |
|---|---|---|---|
| draft (`shader`) | main | medium | 420 s |
| `sceneFix` | main | low | 420 s |
| `sceneReview` | main | medium | 420 s |
| `sceneJudge` | main | low | 180 s |

## The feeling step

A video made from the person's footage first asks one more small question (`server/steps/feel.ts`, main model, low effort), at the same time as the footage is watched: the song's distinct lyric lines go up, and each comes back with an emotion, a tone from dark to bright, a weight, the place of the word that carries it, and whether the song turns there. The answer is kept in the browser by the words alone (`src/director/feeling.ts`), so a remake or a re-timed lyric asks nothing.

`src/feeling` puts it against the clock with the sound (key, brightness, harmonic tension, never tempo) and finds the wind-up to every landing. From there it decides the moments when Claude doesn't, is told to the story and shots steps in a few words per section and part, keeps a soft line that matters on one picture, cuts closer into a big landing, and bends each shot's speed and camera (`bend` and `lean`). A plan keeps the feeling it was made with; plans made before it have none and play as they did.

## Landing the clips

What happens in a clip is measured in the browser, quietly, when the clip is added (`src/timing/read.ts`, `events.ts`; kept in IndexedDB by the file, nothing is sent): bursts of movement, movement that ends, begins or turns back, light that changes, and the clip's own cuts. The watch step is shown two frames of each of the strongest and says which really happen and how hard (`hits`); the shots step may ask for one to land on a part's start, a word, a beat or its end (`land`, `landOn`).

Then code decides for every part at once (`src/timing/solve.ts`, through `src/director/footageTiming.ts`): which second of which clip lands on which accent, what the speed does round it, and which stretch each part plays, saving the best for the drops and not showing the same seconds or the same event twice. The cuts stay where the song and the feeling put them. A part that lands something carries `hit`, `on` and `ramp` (`PartShot`), and its start follows from them; parts without these play as they always did, and so does a part whose start or picture is chosen by hand. Review's replacements are timed again.

## The mix

`Your footage` (`src/director/mix.ts`) is told to the story and plan steps, and then enforced by code: `dealMix` takes the sections a planner gave to footage and moves as few as it must to keep footage inside its share of the time.

## Drawings in the scene

After the shots are chosen and their depth is read, `roomFor` (`footageStills.ts`) works out which places each Inside shot has for a drawing with its words standing round it, and the biggest size each holds. Shots with none aren't offered. While the stills of the cut are drawn, and on into the video playing, `art` (`server/steps/art.ts`, main model, medium effort, needs drawing access) gets the story, the feeling, the cut with what each part shows, the colours and the drawings the song already has. It answers with one thread, two or three rules, one hand, up to three recurring things (each with a start and, where the song changes it, an end) and the parts each stands in. At most five drawings, four of them new. `src/director/footageArt.ts` checks it, names the missing drawings before they exist, and writes `drawn` into the cues, so the placements travel with the parts like everything else (a person's own choice lies over them, `null` meaning none here).

The video goes on without waiting for the answer. When it is in and the cut has been checked, `joinArt` puts the placements into the plan that is on (never in a shot on screen that would show one at once, and not in a shot the check changed to another style). The missing drawings are made by the usual jobs under those ids and join it as they finish. Where one stands is found by `src/inside/drawn.ts` against the depth maps: on the ground, between two layers, far off, or on a wall. What faces the camera must have its foot hidden by something nearer or stand on the ground, must be mostly seen over the whole shot, and the words are laid out round it (`InsideShot.arrange`): they must still be read about as well as without it. A smaller size is tried before another place, another place before none, and there is a least size. If nowhere will do there is none, and the list says so (`src/inside/seated.ts`).

An inside shot's camera can move into its clip (`src/inside/cameraIds.ts`): push, snap, drift or orbit, from the shot's `camera` (Claude's pick in the shots step or the person's in the Part tab), else by its moment. `lens` moves the place's camera and `InsidePass` warps the clip and its nearness by the depth to match (`WARP`), so the words, lines and drawings standing in it go with it and stay behind what is nearer. 'still' leaves the frame as it was.

Lines along the clip's own edges cost no call. `measure.worker.ts` finds them on every second depth sample (up to 220 a frame), `linesOver` follows up to 130 through the seconds a shot plays, and `recipes.ts` gives each moment its acts. A long shot changes act every two bars. `INSIDE[moment].acts` empty means none (hush).

When all are in, `artReview` sees one still per placement and moves, takes out or has redrawn (two at most) whatever looks stuck on: one round, only on the video it was made for, never in a part on screen.

