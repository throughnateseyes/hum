# Hum: sound → feeling → space

**Drop in a song. Hum hears what it's made of, finds the feeling in it, and turns it into a video.**

![Six worlds Claude made with Hum: a painted sky with a sun hauled up by hand, an apartment block that spells out a rap, glowing jellyfish around a small submarine, a heap of office chairs under pink letters, swimmers in a ring seen from above, and a heron built of driftwood](hum/docs/worlds.jpg)

*Six songs, six worlds: a break-up ballad, rap, bass music, punk, bilingual pop, and a piece with no words at all. The ballad is a whole film; the other five are short tests.*

Hum is an experiment in how you can carry the feeling of a song into something you can see. It asks two questions: what does this song feel like, and what is that feeling made of?

To answer them, Hum takes the song apart: the drums, the bass, the melody, the voice, every word and when it is sung. It maps where the song waits, climbs, drops and breathes. Then that becomes a place, a story or a texture that moves because the music does.

There are two ways to use it:

- **[Hum for Claude](#hum-for-claude)**: give Claude a song in a chat, and it invents a 3D world for that song and films it. The lyrics are real things in the scene.
- **[Hum Studio](#hum-studio)**: make the video yourself in your browser, with nearly 100 looks, your own clips and photos, and a timeline.

They work together: a film from Claude can go into the Studio as a clip.

Want to know what happens underneath? [Every tool, and what it does](#every-tool-and-what-it-does).

---

# Hum for Claude

You bring a song. Claude finds out what it's about, comes up with a world for it, builds that world in 3D and films it. You decide the direction and give notes, in plain words.

No two songs get the same world. There are no templates here.

## What you can make

- **A ballad or story song:** a short film with characters.
- **Rap, or lots of words:** lyrics that change as fast as they're sung, on shutters, signs or a departure board.
- **Dance, bass or techno:** a machine, a creature or a crowd that holds back in the build and lets go on the drop.
- **Pop with a big hook:** a dance and a place that come back bigger every chorus.
- **No lyrics at all:** something that grows, travels or gets built, note by note.
- **Another language, or two at once:** letters from any font, like Korean and English side by side.

Ballad, rap, bass, punk, pop and ambient have been tried. Hum has written advice for other kinds of music, but no test film yet.

## Start

You need [Claude Code](https://claude.com/claude-code) (signed in), [Node.js](https://nodejs.org) 22 or newer, Google Chrome and [ffmpeg](https://ffmpeg.org).

```bash
git clone https://github.com/throughnateseyes/hum.git
cd hum/hum && npm install && cd ..
claude
```

Type `/hum`, drop your song into the chat and send it. Add anything you already know: "it's a break-up song", "no people", "only the first minute".

To use it from any folder, install it as a plugin inside Claude Code, then type `/hum:hum`:

```
/plugin install hum --marketplace throughnateseyes/hum
```

## What happens

1. **It listens.** Hum finds the beat, the parts of the song and the time of every word. If it isn't sure about a line, it asks you to listen.
2. **It reads up.** Claude looks up what the song is about and who wrote it, and keeps its sources.
3. **You pick an idea.** You get three, each with a real picture.
4. **It builds, then checks itself.** Hum measures every shot for things that look broken: an arm through a blanket, a bent wrist, a floating cup. Then a second Claude, which hasn't seen the scene, looks at every hand and face up close.
5. **You watch a draft with sound**, and say what should change.
6. **It films the finished version** at 2560 × 1440.

## Changing things

Say when, what, and what you'd like instead:

- "At 0:14 the waves hit the platform."
- "The words come late in the chorus."
- "Give her a different coat, and a slower camera at the end."

Only the shots that changed are filmed again. Everything about a song stays in one folder on your computer, so you can pick it up in a new chat: type `/hum go on with <song>`.

## Good to know

- **Time.** The finished film takes about 40 minutes for each minute of song on an M4 laptop, plugged in. That part uses your computer, not your Claude usage. 1080 is faster, 4K much slower.
- **Shape.** Films are wide. Cropping one to tall can cut off words; for tall and square videos, use the Studio.
- **Word times.** Most words land within a tenth or two of a second. That needs a graphics card and words in the Latin alphabet, and works best in English. Hum tells you when its times are rougher.
- **First run.** Hum downloads two listening models, about 290 MB together.

---

# Hum Studio

A studio in your browser, running on your own computer. Drop in a song and Hum makes a first video right away. Then change as much or as little as you like.

![A grid of Hum looks: tumbling cubes, a neon branching organism and its botanical twin, a woodblock willow lake, butterfly wings, halftone flows, a heart of beads, a tower of lit rooms, scattered lyric words, a glass room, jellyfish, a shoal of fish, an orrery above the clouds and a night train](hum/docs/new-looks.jpg)

Each look is a study of one texture and how it might move if it could hear. Concrete strains through the build and slams into a new shape on the drop. Fountains wait, then fire all at once. Falling code freezes mid-air, and gardens grow with the song.

## What you can do

- **Get a video from one song.** Hum picks a look for every part of the song and cuts on the musical phrases.
- **Use your own clips and photos.** Hum finds the moments in your clips and lands them on drops, words and beats. **Inside** stands the lyrics in the footage itself, so people walk in front of them.
- **Edit every shot.** Pick, split, combine and swap on a timeline. Everything can be undone, and your work is kept as you go.
- **Style the lyrics.** Hum finds and times them for you, or you paste your own. They can fade, slam in, or fill the frame one word at a time.
- **See how Hum hears the song.** The **Breakdown** (`B`) shows its sections, drops, drums, harmony, voice and feeling.
- **Describe a feeling, get a look.** Claude can also write a brand-new scene for you, live.
- **Add a finish.** Hand-drawn, dither, halftone, ASCII, grain and more.
- **Export for anywhere.** MP4 with sound, in 9:16, 4:5, 1:1 or 16:9, or a ready clip for socials.

## Start

[Try it online](https://hum-pi-eight.vercel.app), or run it yourself. You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/throughnateseyes/hum.git
cd hum/hum
npm install
npm run dev
```

Open http://localhost:5173 and drop in a song, or pick one of the two demo tracks.

## Using Claude in the Studio (optional)

The Studio works without AI: planning a video and finding a look both have an offline version. To have Claude do them, use one of these:

- **Claude Code, signed in.** `npm run dev` finds it by itself. No key needed.
- **An Anthropic API key.** Copy `hum/.env.example` to `hum/.env.local` and set `ANTHROPIC_API_KEY`. The key stays on the server.

The [full Studio guide](hum/README.md) has every feature, the keyboard shortcuts, and how to add your own looks.

---

# Every tool, and what it does

**Claude does the inventing. Hum does the hearing, the timing, the checking and the filming.** The tools below are how they hand work to each other.

## What Hum hears

This runs on your own computer and doesn't use Claude. Both ways of using Hum build on it.

- **Rhythm:** tempo, beats, bars, and every kick, snare and hat.
- **Notes:** bass and lead notes, chords, key and key changes.
- **Shape:** intro, verse, chorus, build, drop and outro, and how big each drop is.
- **Voice:** when somebody sings, and when each word starts and ends.
- **Feeling:** energy, tension, release and warmth, from moment to moment.

## Hum for Claude: the tools

Claude works with one command, `draw`, and runs it in the terminal for you. It lives in `.claude/skills/hum/scripts/draw`. Each call does one job and ends by saying what comes next.

**Hear the song**

| Tool | What it does |
|---|---|
| `draw start <file>` | Hears the song, finds its lyrics, times every word, and makes a folder for it |
| `draw words <song>` | Lists every line with its time and how sure Hum is, and takes corrections like `12 late 0.3` |
| `draw listen <song>` | Opens a sing-along of only the lines Hum isn't sure about |
| `draw status <song>` | Says where the song stands and what comes next |

**Find the idea**

| Tool | What it does |
|---|---|
| `draw ask <song> research` | Writes down what Claude should find out about the song |
| `draw take <song> research` | Checks what Claude found, and keeps it with its sources |

**Build and film the world**

| Tool | What it does |
|---|---|
| `draw world <song>` | Starts the 3D world: the song's times, a plan to fill in, and the file the shots go in |
| `draw world <song> still` | Takes one picture of every shot, on one sheet |
| `draw world <song> check` | Measures every shot: are the words readable while they're sung? Does anything go through something, float, jump or freeze? |
| `draw world <song> look` | Makes close-ups of every hand and face, for a second Claude to review |
| `draw world <song> rough` | Films the draft with sound, at 1280 × 720 |
| `draw world <song> full` | Films the finished version at 2560 × 1440, or the `--size` you ask for. Goes on where it stopped |
| `draw world <song> song` | Brings corrected word times into the world |

`draw help` lists every option. An older way makes flat, painted places instead of 3D, with `ask`, `take`, `pick`, `yes`, `back`, `shot`, `look`, `film`, `save` and `cost`: see [painted.md](.claude/skills/hum/references/painted.md).

**What the worlds are built from**

Claude writes each shot as code, with [three.js](https://threejs.org) and these parts:

| Part | What's in it |
|---|---|
| `hum-world` | Materials, shapes, light, cameras, and letters made as real objects |
| `hum-world/music` | The song as movement: beats, hits, notes, builds, drops, voice |
| `hum-world/words` | Lyrics at any speed, in any font and alphabet |
| `hum-world/people` | Characters with a face, working hands and a walk |
| `hum-world/dancing` | One dancer or two hundred, moving on the count |
| `hum-world/growing` | Things that sprout, get drawn, wave or pass by |
| `hum-world/camera` | Cameras that cut, orbit, ride, push and shake |

## Hum Studio: the tools

You press a button and Hum asks Claude one small question at a time. Each question comes with exactly one tool, which is a form for the answer. Hum checks the answer, then carries it out.

**Plan the video**

| Tool | What Claude gives back |
|---|---|
| `plan_video` | A look for every part of the song |
| `edit_plan` | Only the parts that change, when you ask for something like "calmer verses" |
| `choose_again` | Another choice for the parts you want redone |
| `write_feeling` | The emotion of every line, how much it matters, and the word that carries it |

**Make a look**

| Tool | What Claude gives back |
|---|---|
| `make_preset` | A look from a sentence: scene, effects, colours, and what reacts to which sound |
| `write_shader` | A brand-new scene, written as GLSL code |
| `fixed_scene` | The same scene, mended when it doesn't run |
| `review_scene` | What it sees in pictures of the scene, and a better version if it needs one |
| `pick_version` | The better of two versions |

**Cut your footage**

| Tool | What Claude gives back |
|---|---|
| `write_notes` | What is in each clip and photo |
| `write_story` | The idea of the video, and what each part of the song should show |
| `choose_shots` | Which clip goes where, how it's framed, and what it should land on |
| `check_cut` | The weak shots in the finished cut, each with a replacement |

**Add drawings**

| Tool | What Claude gives back |
|---|---|
| `choose_drawings` | What to draw for this song, in one shared style |
| `draw` | One drawing, stroke by stroke |
| `judge` | Whether the drawing reads as what it should be |
| `line_figure` | One moving line figure |
| `direct_art` | Where the drawings stand in your footage |
| `check_drawings` | Which of them should change, once they're in place |

**Draw this song** (a whole painted video, only on your own computer)

| Tool | What Claude gives back |
|---|---|
| `song_brief` | What the song is about, and what its lines could be in a picture |
| `pitch` | A style made up for this song, with a key picture |
| `board` | The story, the places and the cast |
| `rough_cut` | Every place in simple shapes |
| `cast_member` | Somebody or something that comes back |
| `place` | One finished place |
| `review_place` | What works in a place, and what to change |
| `mended` | Only the pieces that had to change |

How these fit together, and which model does what: [DIRECTOR.md](hum/docs/DIRECTOR.md) and [PAINTED.md](hum/docs/PAINTED.md).

## If you're an agent reading this

- **Making a film for a song:** follow [SKILL.md](.claude/skills/hum/SKILL.md) from the top. Read [world.md](.claude/skills/hum/references/world.md) before the first shot, and [selfcheck.md](.claude/skills/hum/references/selfcheck.md) before the first `check`.
- **Somebody wants templates, their own footage or a tall video:** run the Studio with `npm run dev` in `hum/`, and give them the address it prints.
- **Changing Hum itself:** start with [how it's built](hum/README.md#how-its-built) and [the design decisions](hum/docs/DESIGN.md).
- **The person brings the song.** Never download one.

---

# About Hum

## Privacy

- **Your audio never leaves your computer.** Hearing the song and timing the words happen there.
- **Lyrics lookup** sends the title, artist and length to [LRCLIB](https://lrclib.net), a free lyrics library.
- **Hum for Claude:** Claude reads the lyrics and what Hum heard, looks the song up on the web, and sees the pictures it makes. It never gets the audio.
- **The Studio's AI,** if you use it, gets a description of the song and its lyrics. When it cuts your footage, it also gets still pictures of your clips and photos, never a whole clip.
- **The Studio keeps your work** (the last song, clips, photos and video) in your browser's own storage.

Bring music you're allowed to use. Making a video doesn't give you the right to publish somebody else's song.

## Hosting the Studio

It's a static Vite app with one serverless function. On Vercel, import the `hum` folder and set `ANTHROPIC_API_KEY`; without a key it still works with the offline director. Access codes, daily budgets and what each action costs are in the [deploying guide](hum/README.md#deploying-eg-on-your-site).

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

## License

[MIT](LICENSE): use it, change it, share it. Code and models Hum borrows keep their own licenses, listed in [hum/THIRD_PARTY.md](hum/THIRD_PARTY.md). The license covers Hum, not the songs, photos and videos you put into it.
