#!/usr/bin/env node
/**
 * "Draw this song" by hand: the same steps, instructions and checks as Hum's Draw page (docs/PAINTED.md), for when
 * Claude does the drawing in a chat. Hum itself does all the hearing, checking, painting and filming, in a Chrome
 * without a window; nothing here asks Claude anything. `node draw.mjs help` says how. The skill that goes with it
 * is .claude/skills/hum.
 */
import { existsSync } from 'node:fs';
import { ask, back, cost, pick, shot, take, yes } from './lib/answers.mjs';
import { Sorry, videosHome } from './lib/files.mjs';
import { film, look, save } from './lib/pictures.mjs';
import { PROJECT } from './lib/server.mjs';
import { listen, start, status, words } from './lib/song.mjs';
import { STEPS } from './lib/steps.mjs';
import { world } from './lib/world.mjs';

const HELP = `Draw a song by hand. JOB is a job folder, the song's folder, or its name in ${videosHome()}.

  start <audio | project.hum> [--lyrics file.txt|.lrc] [--title T --artist A] [--job folder] [--again]
                                    hear the song, find its words, check them; a .hum with a drawing is taken up
  status JOB                        where it stands, what is next, what it took
  words JOB                         every line by number, its time and how sure Hum is
  words JOB 12 late 0.3  14 ok  15 early 0.2  12 word 3 "text"  gap 1 nothing  all ok
                                    what somebody who listened says; --text file: other words altogether; check: listen again
  listen JOB [--clips] [--lines 12,14]
                                    the unsure places for an ear: Hum's sing-along in a window, or a small video
  ask JOB <step> [id|all] [--note "what should be different"] [--anew]
                                    writes what the step is told. Steps: ${Object.keys(STEPS).join(', ')}
  take JOB <step> [id] [answer.json] [--tokens 65000] [--saw pages.txt]
                                    checks the answer (answers/<step>-<id>.json) and takes it in. Exit 1: refused
  cost JOB <step> [id] 65000        what that answer took, when it is only known afterwards
  pick JOB p2 [--note "…"]          this direction
  yes JOB rough | first             the owner says yes
  back JOB research|direction|pick|board|rough|places
                                    before that step again (what was there is kept in earlier/)
  shot JOB <place> <shot> [--view -300,-200,900,506] [--end …] [--tall …] [--tall-end …]
                                    where the camera of one shot looks, without drawing anything again; alone: prints it
  look JOB [directions | cast [id] | words [place] | story | place <id>] [--at 12,40.5] [--shape wide,tall,square]
                                    pictures, in pictures/
  film JOB [--rough] [--small] [--shape wide|tall|square] [--from 40 --to 60 | --place id] [--fps 30|60]
                                    a video with the song, in films/. --small: under 25 MB
  save JOB [--to folder] [--shape wide,tall] [--no-film] [--again]
                                    the .hum and the full-size videos

  world JOB [new]                   the song as a small 3D world: song.js, plan.md, shots.js in the job's world/
  world JOB still [--at 12,40.5 | --shot a,b] [--big]
                                    pictures; alone: one of every shot, side by side
  world JOB check [--shot a]        is every word in the picture while it is sung, large enough, not hidden? Does anybody
                                    go through a thing, lose what they carry, float, jump or freeze?
  world JOB look [--shot a] [--rows 36]
                                    small close pictures of every hand and face where it matters, for a reviewer, and what to ask
  world JOB rough | full [--from 40 --to 60] [--shot a] [--again] [--lanes 2] [--size 1080|1440|2160]
                                    the film with its sound. Only shots that changed are filmed again; --shot: these too
                                    rough: the draft, 1280x720. full: drawn anew at 2560x1440 (or --size), never blown up
  world JOB song                    after the words were mended: their times again

Commands that need Hum wait for each other. Films can take as long as the song or longer: run those in the background.`;

const FLAGS = new Set(['rough', 'small', 'clips', 'anew', 'no-film', 'again', 'big', 'help']);
const KNOWN = new Set([...FLAGS, 'lyrics', 'title', 'artist', 'job', 'text', 'lines', 'note', 'tokens', 'saw', 'at', 'shape', 'from', 'to', 'place', 'fps', 'shot', 'view', 'end', 'tall', 'tall-end', 'lanes', 'size', 'rows']);
function typed(argv) {
  const rest = [];
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      rest.push(a);
      continue;
    }
    const [k, v] = a.slice(2).split(/=(.*)/s);
    if (!KNOWN.has(k)) throw new Sorry(`There is no --${k}. See: help`);
    if (FLAGS.has(k)) o[k] = true;
    else {
      o[k] = v ?? argv[++i];
      if (o[k] === undefined) throw new Sorry(`--${k} needs something after it.`);
    }
  }
  for (const k of ['lyrics', 'text', 'saw']) if (o[k] && !existsSync(o[k])) throw new Sorry(`There is no file ${o[k]}.`);
  return { rest, o };
}

const COMMANDS = { start, status, words, listen, ask, take, cost, pick, yes, back, shot, look, film, save, world };
const [command, ...argv] = process.argv.slice(2);
const began = Date.now();
try {
  const { rest, o } = typed(argv);
  if (!command || ['help', '--help', '-h'].includes(command) || o.help) console.log(HELP);
  else if (!COMMANDS[command]) throw new Sorry(`There is no command "${command}". There are: ${Object.keys(COMMANDS).join(', ')}. More: help`);
  else await COMMANDS[command](rest, o);
} catch (e) {
  if (e instanceof Sorry) console.error(e.message);
  else console.error(`It didn't work: ${e.message}\n(project: ${PROJECT}; what the page said is in the job's log.txt)${process.env.HUM_DRAW_TIMES ? `\n${e.stack}` : ''}`);
  process.exitCode ||= e instanceof Sorry ? 2 : 1;
}
if (process.env.HUM_DRAW_TIMES) console.log(`[${command}: ${((Date.now() - began) / 1000).toFixed(1)} s]`);
// (an open connection of a dev server must not keep it from ending)
process.exit();
