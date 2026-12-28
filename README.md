# Hum: sound → feeling → space

**Drop in a song. Hum hears what it's made of, finds the feeling in it, and turns it into a video.**

![Six worlds Claude made with Hum: a painted sky with a sun hauled up by hand, an apartment block that spells out a rap, glowing jellyfish around a small submarine, a heap of office chairs under pink letters, swimmers in a ring seen from above, and a heron built of driftwood](hum/docs/worlds.jpg)

*Six songs, six worlds: a break-up ballad, rap, bass music, punk, bilingual pop, and a piece with no words at all. The ballad is a whole film; the other five are short tests.*

## Two ways to use it

| | **Hum for Claude** | **Hum Studio** |
|---|---|---|
| What it does | Claude researches your song, then invents a small 3D world only for it, with the lyrics as real things in the scene | You make the video yourself, from nearly 100 looks and your own photos and videos |
| Where | In a chat, with [Claude Code](https://claude.com/claude-code). No app to learn | In your browser, on your own computer |
| You do | Drop in a song, pick one of three ideas, give notes on a rough version | Pick, drag, cut and change every shot on a timeline |
| Best for | One-off films, stories, characters | Templates, your own footage, quick clips for socials, fine control |

They go together: a film Claude made can be dropped into the Studio as a clip.

**Which one do I want?**

| I want … | Use | How |
|---|---|---|
| a film with its own world, made for this one song: a story with characters, or no people at all | Hum for Claude | `/hum`, drop the MP3, and say anything you already know: "it's a break-up song", "no people", "only the first minute" |
| to change something in that film | Hum for Claude | Say when, what and what instead: "at 0:14 the waves hit the platform", "the words come late in the chorus" |
| a video in a minute, from a template | Hum Studio | Drop the song in and press Make |
| my own clips and photos cut to the music | Hum Studio | Add them on the Video tab |
| to choose every shot, cut and effect by hand | Hum Studio | The timeline |
| tall or square versions for socials | Hum Studio | Pick 9:16, 4:5 or 1:1. A film from Claude is made wide, so cropping it can cut off words |
| Claude's film mixed with my own footage | Both | Make the film with `/hum`, then add it in the Studio as a clip |

**What can I make with it?**

| I have … | Hum for Claude can make |
|---|---|
| a ballad or a story song | A short film with characters, where the words are part of the scene: signs, letters on a shelf, stars in a cloth |
| rap, or anything with a lot of words | Words that hand over in one place at the speed they're sung, on something that can change, like shutters or a departure board |
| dance music, bass or techno | A machine, a creature or a crowd that gains something every few bars, holds back in the build and lets go on the drop |
| pop with a big hook | A move and a place for the hook that comes back bigger each time, with dancers |
| an instrumental, ambient or film music | A film with no words: something that grows, travels or gets built, note by note |
| a song in another language, or in two | Letters from any font, Korean and English side by side for instance |
| only a minute for a teaser | The first minute, or any part you name |

It's a way of thinking, not a set of templates: two songs of the same kind get two different worlds. Rap, bass, punk, pop and ambient have each been tried on a short test song. Other kinds have written advice, but no test film yet.

### Hum for Claude

You need [Node.js](https://nodejs.org) 22 or newer, Google Chrome, [ffmpeg](https://ffmpeg.org), and Claude Code, signed in.

```bash
git clone https://github.com/throughnateseyes/hum.git
cd hum/hum && npm install && cd ..
claude
```

Then type `/hum`, drop your song into the chat, and send it. What happens next:

1. **It listens.** Hum finds the beat, the parts of the song and the time of every word, by hearing the sung letters: most words land within a tenth or two of a second. Where it isn't sure, it asks you to listen. (The first time, this downloads two listening models, together about 290 MB. Your song never leaves your computer. Exact word times need words in the Latin alphabet, work best in English, and need a graphics card; elsewhere Hum says that they are rougher.)
2. **It reads up.** What the song is about, who wrote it and why, with sources.
3. **Three ideas**, each with a real picture. You pick one.
4. **It checks itself.** Hum measures every frame for things that look broken: an arm through a blanket, a bent wrist, a cup that floats, somebody who freezes. Then a second Claude, which hasn't seen the scene before, looks over close-ups of every hand and face.
5. **A draft**, with sound: the whole song, or only the first minute if you'd like to see that first. It is smaller and softer than the finished film. You say what should be different, as often as you like. Only the shots that changed are filmed again.
6. **The finished film**, 2560 × 1440. It is drawn anew at that size, not blown up from the draft, so it is really sharper. This only needs your computer, no more of your Claude usage: expect about 40 minutes for each minute of song on an M4 laptop, plugged in. You can ask for 1080 (faster) or 4K (much slower) instead.

It is a conversation, so you can step in anywhere: ask for another ending, a different coat, a slower camera, or a word a little earlier. Everything about a song stays in its own folder (`videos/<song>`), and `/hum go on with <song>` picks it up in a new chat.

To have the skill in every folder, install it as a plugin: `/plugin install hum --marketplace throughnateseyes/hum`, then use `/hum:hum`.

### Hum Studio

```bash
cd hum/hum
npm install
npm run dev
```

Open http://localhost:5173 and drop in a song. More under [Run it](#run-it), or [try it online](https://hum-pi-eight.vercel.app).

Bring music you're allowed to use: making a video doesn't give you the right to publish somebody else's song.

## The idea

**Hum is an experiment in how texture can carry the feeling of a song.**

Drop in a track and Hum dissects it. It pulls apart the kick, snare and hats, the bass and the melody, and the voice. It maps how the song is built: where it waits, where it climbs, where it drops and where it breathes. Underneath that it reads the emotion: how much tension is building, when it releases, how warm or cold the song is, and how big each moment feels.

Then it turns all of that from audio into a space you can see. Concrete facades shift with the rhythm, and brutalist blocks strain into cantilevers through the build before slamming into a new shape on the drop. Fountains wait through the build, then fire all at once. Falling code freezes mid-air, an avenue of gold leaves lifts in a storm, ink prints onto paper, and gardens grow with the song. Each look is a study of one texture and how it might move if it could hear.

![A grid of Hum looks: tumbling cubes, a neon branching organism and its botanical twin, a woodblock willow lake, butterfly wings, halftone flows, a heart of beads, a tower of lit rooms, scattered lyric words, a glass room, jellyfish, a shoal of fish, an orrery above the clouds and a night train](hum/docs/new-looks.jpg)

It's a studio for experimenting rather than a video template. You can make music videos with it, and render what you see, but the real question it asks is: what does this song feel like, and what is that feeling made of?

## What the Studio does

- **Dissects the song.** Tempo, sections (intro, verse, chorus, build, drop, outro), drops rated by how big they are, drum hits, bass and lead notes, harmony and key changes, vocals, genre, instruments and mood. The **Breakdown** view (`B`) shows all of it on a timeline.
- **Finds the feeling.** Hum turns that analysis into one emotional state every look shares: how intense the moment is, the tension winding up before a drop, the afterglow when it lands, and how warm it is. It also tracks a shared wind and a time of day that runs from dawn to dusk across the song, so a cut from one look to the next keeps the same weather and light.
- **Textures that listen.** Nearly 100 hand-built looks: 3D places (concrete, water, gardens, night cities), shader fields, ink and print, paper cut-outs, particles, type and photo treatments. Each one is designed around its quiet parts, its build-up and its drop, not only the beat. Looks come in families of variations, and you can drag any audio layer onto any slider to make it react to that layer too.
- **Lyrics, found and timed.** Lyrics come from the file's tags or from [LRCLIB](https://lrclib.net), a free lyrics library. You can also search LRCLIB or paste lyrics yourself; Hum then times each line by listening to the song on your computer. The lyric style follows the song's mood: soft fades, blur-ins, words that slam in, or a newspaper-cutout ransom note.
- **Feels the words.** Hum (with Claude, or a small word list on its own) reads every sung line for its emotion, how much it matters and the word that carries it. In videos made from your footage, that and the sound decide what each part should feel like, where the picture waits for a word, and how a build winds up to its landing. The Breakdown shows it as a curve.
- **Make a video.** Hum plans a look for every part of the song (with Claude, or offline) and cuts between them on musical phrases. The **Pace** setting makes it cut slower or faster.
- **Edit it shot by shot.** The timeline shows one block per shot under the song's sections. Click to pick a shot (⌘/Ctrl-click or Shift-click for more), right-click for a menu, split with `C`, combine with `⌘/Ctrl+J`, and zoom in to work closely. The right panel has three tabs: **Video** for the whole video, **Part** for the picked shot (its look, five quick picks on `1`–`5`, hand-drawn, pop-ups, lyrics and fine-tuning) and **Render**. `X` skips the shot playing and `K` likes it, in full screen too.
- **Nothing to save.** Every change is kept as you make it, `⌘/Ctrl+Z` and `⇧⌘Z` undo and redo all of it, and the song, your clips and your video come back after a reload.
- **Your own footage.** Drop in video clips and the footage looks cut them on the beat in the song's colours, with graphics in six styles you can pick and shuffle. Where a clip runs slowly Hum draws the moments between its frames, so it glides. **Inside** goes further: Hum reads how deep each clip is, on your computer, and stands the lyrics and shapes in the place itself, so people and cars pass in front of them. Hum also finds the moments inside your clips and lands them on drops, words and beats. **Your footage** (Video tab) says how much of the video is yours: only yours, mostly yours, mixed, or mostly Hum's looks.
- **Finishes.** A hand-drawn mode, an effect stack (dither, halftone, ASCII, grain…), an Impact knob, pop-up instrument windows, Knockout lyrics (one huge word at a time), and 9:16 / 4:5 / 1:1 frames for reels.
- **Save it.** Render any stretch to MP4 with sound, at any size, make a clip for socials in one click, or save a still PNG.
- **An AI director.** Describe a feeling and get a look, or a brand-new GLSL scene written and compiled live.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/throughnateseyes/hum.git
cd hum/hum
npm install
npm run dev
```

Open http://localhost:5173 and drop a song onto the page, or pick one of the two built-in demo tracks.

### The AI director (optional)

Everything works without AI: the video planner and director have offline fallbacks. To plan videos and write looks with Claude, do one of these:

- **Claude Code installed and signed in:** in `npm run dev`, Hum uses the `claude` command on your own computer, so there's no key to manage. It only answers requests from that computer.
- **An Anthropic API key:** copy `hum/.env.example` to `hum/.env.local` and set `ANTHROPIC_API_KEY`. The key stays on the server and is never sent to the browser. `.env*` files are ignored by git.

More detail is in [hum/docs/DIRECTOR.md](hum/docs/DIRECTOR.md).

## Privacy

- Your audio never leaves your computer. Analysis and lyric timing run in the browser.
- The last song, your video clips, your photos and the video you made are kept in the browser's own storage on your computer, so a reload brings them back. Loading another song replaces the saved one, and removing a clip forgets it.
- Lyric lookup sends only the song's title, artist and length to LRCLIB.
- The AI director sends a text description of the song (its sections, mood and tags, and lyrics when there are any) to Claude, and nothing else.

## Hosting it

Hum is a static Vite app plus one serverless function (`hum/api/director.ts`) for the AI director. On Vercel, import the `hum` folder and set `ANTHROPIC_API_KEY`. These settings keep the bill small:

- `HUM_ACCESS_CODES` gives each person their own code, like `sam=river-42, jo=blue-moon`. Remove someone's entry to cut them off. (`HUM_ACCESS_CODE` still works as one shared code.)
- `HUM_DAILY_BUDGET` is the most the AI may spend per day for everyone together, in dollars (default 5). `HUM_CODE_DAILY_BUDGET` is the most per code per day (default 1). Spending is counted from what each Claude call actually used.
- `HUM_RATE_LIMIT` caps requests per visitor per hour (default 20).
- Add Upstash Redis (free tier, through Vercel's Marketplace) so these counts are shared by every server instance. Without it, each instance counts on its own and the limits are only approximate.

A Make a video costs about $0.04 on the default model. When a limit is hit, the offline director takes over, so the site keeps working. Also set a monthly spend limit on the API key in the Anthropic Console as a hard backstop.

Without a key, the hosted site still works with the offline director.

Visitors without a code can use everything except the AI. When they press an AI action (Make a video, describe a feeling, a new scene), Hum asks for a code and then carries on with that action. The same box links to this repo and explains how to run Hum on their own computer with their own Claude sign-in. If the site has no key at all, the box just says AI is off here. The server is the real check: codes and limits are enforced in `hum/server/`, never in the browser. The welcome screen asks for the code too, under the demos. A saved code can be changed or forgotten under Video → More.

## How I built it

I designed and directed Hum. The code was written by Claude, through Claude Code, in a running
conversation with me. The commits say so: most carry a `Co-Authored-By: Claude` line.

My part was the decisions: what each look and each moment should feel like, what a build should do
before a drop, how the studio should behave, and what to leave out. Claude's part was building it,
proposing ways to do it, and explaining the trade-offs so I could choose. Most changes went the
same way. I described what something should feel like, often with a reference. Claude built it. I
watched it run against real songs and against contact sheets of a song's key moments, said what was
off, and we went again until it was right.

A few things kept that loop honest:

- **A shared brief.** It started from [a brief](hum/docs/BRIEF.md) with the visual direction taken from
  reference reels and a quality bar for every look: good when paused, and you feel every hit when
  the music plays. Several Claude sessions built different parts of the app at the same time from it,
  and I judged what came back.
- **Prototypes before merges.** Bigger ideas, like Claude as the editor, words standing in the
  footage and people cut out of their clips, were built as separate prototypes on their own branches
  and tried on their own. They were merged only once they worked.
- **Rules the code keeps.** Claude chooses and the code moves: the AI picks moments and looks, and
  never times a frame. The song's audio never leaves your computer. Everything works without AI.

The decisions behind the design, and why, are in [hum/docs/DESIGN.md](hum/docs/DESIGN.md).

## The full guide

[hum/README.md](hum/README.md) explains every feature, the keyboard shortcuts, how the app is built, and how to add your own scenes, effects and looks.

## License

[MIT](LICENSE): use it, change it, share it. Code and models Hum borrows keep their own licenses, listed in
[hum/THIRD_PARTY.md](hum/THIRD_PARTY.md). The license covers Hum, not the songs, photos and videos you put into it.
