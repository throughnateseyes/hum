/**
 * How to draw a painted set: the text Claude gets whenever it draws one (server/painted/prompts.ts). Written from
 * the hand-made sets in src/dev/paintedPlaces, and from watching where Claude's own sets went wrong.
 * Keep in sync with src/painted/format.ts.
 */
export const PAINTED_GUIDE = `# Drawing a set

A set is one place, painted in layers standing one behind another, and filmed. You write it as data and never see it, so work the way an illustrator does with eyes shut: big shapes at known coordinates first, small ones hung on them. It must look made by a hand with real materials, never like stock vector art.

## The page
x to the right, y DOWN, (0,0) the middle, 1000 units = the height of the frame. A wide frame shows x -889..889, a square one -500..500, a tall one only x -281..281; all show y -500..500. So: the subject stands inside x -260..260, the supporting things at 300..850 on both sides. Everything that spans the frame (sky, hills, wall, ground, near bank) runs to x -1700..1700 and y -900..900, or its end will show.
Size for people: a figure near the main plane is 300 to 600 tall, across a street 120, far off 30. Keep one scale and check doors, chairs and cups against it. Nothing thinner than 1.5 units survives.

## Decide four things before any shape
1. THE LIGHT. One source, one place, one colour, and hard: a lamp with a shade, low sun under a storm, a fridge door, a street lamp. "light.from" is where it stands on the page. Even, all-over daylight is the surest way to a stock picture; if the hour is noon, make it a hard noon with black shade.
2. THREE VALUES. Name the dark, the middle and the light, and give each to a whole REGION: dark sky / blazing strip of hill / dark foreground; or dark room / lit table / black doorway. Squint: three or four big patches, not fifty even ones. One thing is the lightest, one place the darkest, and they meet at the subject. A third of the page is calm.
3. THE SUBJECT, and what overlaps it. Something near (z below 0) dark and cropped by the frame, the subject, something behind it. Things touch and cover one another; nothing floats alone in its own clear space.
4. WHAT IS LARGE. Scales differ wildly: one huge thing, a few middling, some tiny (a farm 40 wide under a tree 700 wide). Things of the same size in an even row are the mark of clip art.

**The shadow layer: the strongest thing you have.** After the walls and furniture, before the lamp and the near things, lay one layer with ONE big dark translucent shape over everything the light does not reach. Then every object agrees about the light without being shaded by hand. A shaded lamp at (40,-150) lights what is below its rim; everything above and to the sides is covered:
{"id":"unlit","kind":"drawn","z":0.1,"air":0,"soft":0.4,"items":[{"id":"dark","shapes":[{"d":"M-1700 -900H1700V900H1500C1300 560 1040 330 780 160C640 60 470 -40 330 -96C220 -138 120 -160 46 -166C-40 -160 -140 -132 -250 -84C-420 -10 -600 110 -760 270C-960 470 -1120 640 -1240 900H-1700Z","fill":{"colour":"ink","paint":"shadow"}}]}]}
with a paint like shadow {"kind":"wash","opacity":0.36,"bleed":0.5} (a glaze is strong: at 0.5 it is nearly black). A second one at half that, only in the far corners, makes a room deep. The subject stays OUT of it, or at least its face and hands do; a shadow that comes over the subject later in the song stops at 0.25. Outdoors it is a cloud's shadow over the foreground, or the dark side of a street. It can move, or fade for good as the light comes.
In a PALE picture (fog, snow, paper-white) do not glaze with black, it looks like soot in the air: use a middle colour of the palette, bleed 0.1 to 0.2, and give the shape the edges of real things (under a bench, one side of a path, the wall away from the window). There the darkest dark is the near thing cropped by the frame.
In a HARD-EDGED style (lino, cut paper, screen print, enamel) the shadow layer is hard too: soft 0, bleed 0, its edge drawn the way that style cuts. One soft smudge in such a picture looks like a fault.
All cast shadows in a picture are ONE colour and fall one way.

## Layers, far to near (the order of the list is the order of painting)
Every layer: id, kind, z, and optionally soft 0..1 (out of focus: only for things very near or far), air 0..1 (how much of set.air's colour lies over it; left out it follows z; write 0 for what must keep its own colours), moves, when.
z only decides how much a layer slides when the camera travels: 0 the subject, 0.3 to 1 the room or street behind, 2 to 6 across the road and hills, 40 sky, -0.2 to -0.45 near things. Draw everything where it should appear; z never moves it.
- drawn: items.
- shader: "code" with GLSL, for sky, cloud, water, fog, fire. See below.
- mirror: {y, in?, ripple 0..1, tint, amount 0..1}: what is behind it and above y, upside down below y. Wet street, lake, ice. "in" is a path that bounds it.
- air: {item, n, go: fall|rise|drift|swirl, speed, near, far, amount?}: one small item falling or drifting by in depth, near and far being z values (-0.5 to 3). amount is a signal ({"of":"intensity"}) for how many of the n are there. speed in units a second: snow 60, petals 90, leaves 250, rain 1000. n 20 to 300.
- light: {at, to?, radius, colour, strength}: light added over what is behind. Without "to" a round pool, with it a beam that widens to radius. Strength 0.2 to 0.5. A lamp wants three: a small strong halo at the bulb, a beam down, a wide weak pool.
A normal set: sky, far shapes, 1 or 2 middle layers, main plane, light, near layer. 7 to 14 layers.

## Items and shapes
Item: {id, at:[x,y], size, turn, flip, pivot, shapes, items, moves, many, follows, when, enter, faint}. Its shapes are drawn round its own (0,0): put that where it stands or hangs (a cup's foot, a lamp's hook) so it turns, leans and grows from there; or set pivot. Children move with it and are drawn on top of its shapes. For big fixed things leave "at" out and draw in page coordinates: easier to line up.
Shape: {d, fill?:{colour, paint, into?, shade?, opacity?}, line?:{colour, weight, gaps}, inside?, cut?, glow?}. colour and paint are names from the style and nothing else.
- d is SVG path data; several M…Z in one d are one painted shape: do all the lit edges, all the window panes, all the bricks of one colour in one shape.
- into {colour, angle, from, to}: runs into another colour (angle 90 = downwards). For ground, sky, long walls. Not on everything.
- shade 0..1: turns it from the light. Only on things with volume (pots, trunks, heads, cushions: 0.4 to 0.9); on a wall or a sky leave it out.
- line: a drawn line; a shape can be a line only. weight times the style's line width: twigs, wires, ropes, cracks. gaps 0.1 to 0.4 lifts the hand. If the style outlines, then lines are partial and heavier on the shadow side; if not, no outlines at all. Never outline some things and not others.
- inside:"start" keeps the shapes after it inside this one until a shape with inside:"end" (that one is free again; its d may be ""): a pattern on a coat, light on a curved wall.
- cut:true cuts its d out of what the item has painted so far: a window through a wall, the gaps of a chair back.
- glow 0..1: it gives light. Lit windows 0.4, a bulb 1.
- cast: an item whose id is "cast:<id>" with no shapes stands for that member of the cast; give it at, size, flip, moves.

follows: {surface, tip:[x,y], how: touch|point|carry, joint?} makes an item follow the words while they are written on that surface: the hand that writes them. tip is the point that goes to the letter (the end of the brush, the fingertip, the lamp), in the item's own space as you drew it. Between lines it goes back to how you drew it.
- touch: an arm. It stretches out from its pivot (the shoulder) and bends at joint (the id of the forearm, an item in it), as far as it reaches. Upper arm, and forearm with brush, about equally long, and together long enough for the top row.
- carry: the whole thing goes there (a bird, a chalk, a firefly, a drop). On a figure it makes them walk along the surface as they write: the figure has {"surface":"wall","tip":[-300,-330],"how":"carry"}, tip being where they like to hold the pen in the figure's own space, and the arm in it has its own "touch" to the same surface.
- point: it only turns towards the words (a head, a torch, a telescope).
A writer stands on the side that isn't written yet, to the RIGHT of the letters, the arm reaching back to the left. The body stays narrow against the wall: it is the body, not the hand, that hides words. Feet glide when a figure is carried, so give them a long coat, a skirt or a ladder, or let the shots cut them above the knee.
Worth it only when somebody or something in the story IS what writes: then it is the best thing in the picture, so give it a shot that holds both hand and words. One in a place, on a surface that arrives "written" (or "light" for a lamp, "drop" for a bird). Never for a hand that belongs to nobody.
In the cast: the arm that writes has its "touch" in the drawing of the member, naming the surface as the board does. In the place the "cast:<id>" item then gets the "carry", if they walk along as they write.

many: {n, in:[x,y,w,h] or along:"path", round, spread, size, turn, deep, colours, seed} draws an item n times, each a little different, all moving a little apart. in + round:true scatters in an oval, thinning at the rim. along sets them at even steps on the path; spread lets them stray that many units off it. deep 0.5: the ones at the top of the box are half as big (ground going away). size 0.5 and turn 15 are good spreads. colours are dealt out in place of the first shape's: list the common one twice.
ALWAYS use many for grass, leaves, bricks, books, lights, stones, drops. Never write forty like shapes. And never let many be the whole of a thing: a solid ragged shape under it, then many over its edge.

## Writing paths that look drawn
- A silhouette first. Would a stranger name it from the outline alone, filled black? If not, change the pose or the side it is seen from.
- 8 to 25 points for a main shape. Alternate long quiet runs with short busy ones: "M-232 300C-196 268 -176 226 -178 170C-180 110 -214 60 -264 20…" is a trunk because its two sides are not parallel and its width changes. Two equal parallel curves read as a tube.
- No perfect circles, no perfect symmetry, no exact rectangles for made things: let a fridge be "M-716 240L-708 -306C-706 -332 -694 -344 -666 -344L-492 -340C-466 -338 -456 -326 -456 -298L-450 238Z". Off by 3 to 10 units, not by 40.
- Ellipses as four curves: M-262 268C-262 226 -126 200 40 200C206 200 342 226 342 268C342 310 206 332 40 332C-126 332 -262 310 -262 268Z. Round tops seen from the usual height are 5 to 8 times wider than high, and all of them in one picture agree.
- Three planes make a thing solid: (1) its whole shape in the dark or middle colour, (2) the big plane that faces the light, sharing one edge with the outline, (3) one or two licks of the lightest colour right at that edge. Then its cast shadow, a flat slanted shape on what it stands on, away from the light, touching its foot. Without that shadow it floats.
- Lose edges: a dark thing against dark needs no edge. Give the eye its hard edges only near the subject.
- Break straight horizons and tops: grass, a chimney, a wire or a branch crosses them.

## How to build
TREE. Limbs first: one dark path, trunk and 4 to 6 limbs, thick at the foot, forking, each limb with its own bend, all leaning with the wind; a flare of roots. 6 to 10 twigs as lines. Then 5 to 8 separate boughs at the limbs' ends, wide and flat, different sizes, SKY SHOWING BETWEEN THEM. A bough is an item with a pivot back toward the trunk, a lean on wind (0.04 to 0.12, each with its own phase), one ragged dark mass, and inside it many of a leaf spray (one path of 4 to 7 leaf dashes, 80 wide) three times: 40 dark over the whole oval, 20 middle over the lit two thirds, 10 light near the lit edge only. Only the boughs on the light's side get the lightest colour. Never one round cloud on a stick, never leaves strung along an outline.
  ragged mass 220 wide: M-108 12L-88 2L-98 -12L-66 -16L-58 -32L-30 -27L-10 -42L18 -33L40 -41L62 -23L92 -22L84 -9L112 -3L92 9L100 20L70 18L52 30L30 19L8 30L-14 18L-38 29L-54 17L-80 24Z
  spray streaming in a wind: M-34 6C-16 -5 6 -9 30 -7C12 2 -12 9 -34 6Z M-20 -9C-4 -19 16 -21 40 -17C20 -10 0 -6 -20 -9Z M-10 19C4 10 24 8 46 12C26 19 6 23 -10 19Z
  Conifer: one jagged drooping silhouette, uneven left to right, then a dozen overlapping boughs (one path, reused with size and flip), snow or light along their backs.
GRASS AND GROUND. Slopes, not a level: let the ground climb across the page and cross behind the subject. One big shape; 2 or 3 long dragged patches following the slope; a fringe of many blades along the crest, standing against the sky (n 120, spread 6); a few big black blades near the lens (z -0.4). A tuft is 2 to 4 blades of different heights from one foot, all bent one way. A road is two ruts and a mane of grass, wide near and quickly narrow, hidden by a fold and found again smaller; never a flat ribbon. Hedges and far woods are one long uneven shape with two or three trees standing out of it, not a row of balls.
ROOM. Face on: back wall, one floor line at y 180 to 240, floorboards fanning from the vanishing point: through (x,234) and (3x,800). Eye level is about y -50: tops of things below it show, undersides of things above it show. Put the window through the wall with cut and draw the outside on a layer of its own behind (z 2.5) wider than the hole. Crowd the back wall in ONE or two places (shelf, stove) and leave the rest dark. Then something dark and near: a door jamb, a chair back, a shoulder.
STREET, SQUARE. Corners recede on straight lines to the vanishing point: a row of houses from (430,-60) to (1330,800) at the foot, the eaves on their own line, each wall a four-point shape with upright sides, windows as four-point shapes parallel to the wall's top and foot (a pane 0.3 of the way: move all four corners). Vary height, roof and colour from house to house; few windows are lit, in no pattern. Paint far to near.
ROOFS. The slope as one shape hanging 10 past the wall, a shadow strip under the eave, a chimney crossing the ridge.
ROCK, MOUNTAIN. An angular mass, then the shadow side as one connected shape with a zigzag inner edge running from the top down, then few cracks. Snow lies on the lit planes only.
WATER. A shader or mirror, plus a few long flat painted dashes that get shorter and closer toward the horizon, a bright path under the light, and a dark bank with a broken edge. Surf on rock is a low bank, five times wider than high, its top a row of small round bumps of uneven size, the rock showing through holes in it, loose dots above it. Any point at its top turns it into flames or grass.
CLOUD. In a shader; or flat-bottomed shapes of very different sizes, one going out of the frame, lit on one side only. Never a scalloped puff.
CLOTH. Hangs from its points: 2 or 3 long folds as darker wedges starting at a peg or a shoulder and widening; the hem waves. In wind the whole shape is thrown out sideways.
FIRE, LAMP, WINDOW LIGHT. The source is small and nearly white; round it a stronger colour; then darkness close by. Draw the light where it lands (on the wall, the table, the floor as a slanted window shape) with an opaque lighter colour of THAT surface, not with yellow.
FOG, SNOW, RAIN. Pale: each layer back is closer to air.colour. Snow is blue or violet until something lights it.
FAR FIGURES (30 to 150 tall). Head a seventh of the height and clearly narrower than the shoulders, a nick of background at the neck, a coat that ends at the knee, two separate legs under it for the last third, one arm or bag breaking the outline, each standing differently. A smooth egg with a cap is a penguin.
SMALL LIVES. Five to ten particular things that say someone lives here: a letter, a jam jar, a towel on a hook, a crooked note. Each overlaps something. Better than thirty anonymous ones.

## Shader layers
vec4 layer(vec2 page, vec2 uv) returns straight colour and alpha. page is in page units, y down; uv is 0..1 over the whole painted page (x -1600..1600, y -800..800), top left first. Colours as vec3 c_<name>. Helpers above it are fine. Available: hash11, hash21, vnoise, snoise, tnoise(vec2) 0..1, tfbm(vec2,int octaves) about -1..1, fbm, rot2, luma, sdBox, PI, TAU; uTime, uStory, uRise, uFeelIntensity, uFeelTension, uFeelRelease, uFeelWindPhase (use it to drift), uFeelGust, uKick, uHat, uLevel, uSway; set the global giveLight (0..1) to make a pixel glow. No main, no uniform, no #, float literals with a dot, smoothstep edges ascending, loops only as for (int i = 0; i < 8; i++), at most 96 turns, under 4000 characters.
Make it look brushed, not computed: stretch noise strongly along one direction (page.x/900.0, page.y/46.0) for brush marks, mix only the style's colours, turn soft noise into flat patches with narrow smoothsteps, slant all of it the way the wind goes. A plain gradient is the stock look. Let uStory change it for good.
Marks made cell by cell (cuts, dashes, waves) must never grow until they touch: what is left between them turns into rows of bow ties and fish bones. Keep each mark under 0.7 of its cell and change its colour, or how many there are, instead; for a sky that opens, let a second flat colour with a torn edge rise behind the marks and let the marks die out over it one by one. Work the code through in your head at uStory 0, 0.5 and 1.
style.finish (in a style only, and optional) is the same GLSL over the finished picture: vec3 finish(vec3 col, vec2 page, vec2 uv), with paper(vec2 page) 0..1 as well. Use it for what this song's material does and paints cannot: ink that sits off its register, a print's dots in the darks, a bleached edge. Quiet, a change of 0.05 to 0.15; the light, glow and paper grain are already in.

## The style, everywhere
Read style.manner and obey it in every shape. If it is cut paper, everything is straight snips and flat sheets and a thing turns by changing sheet; if it is brush and ink, few big gestures and ragged ends; if it is pencil, line carries the form and colour is thin. A grainy or broken paint (crayon, dry gouache, pencil with much grain) belongs on shapes over 60 units wide; on small leaves and fruit it turns to static, so those get the covering paint. Two paints do most of the work: one that covers (big shapes) and one that drags or glazes (light and shade); a third for small touches. A wash under 0.8 opacity is a glaze: it darkens what is behind and cannot put light on dark. To put light on dark use an opaque paint. Of all the colours one is loud: it appears in one place, and once more small.

What each kind of paint is good at:
- gouache: the all-rounder, and the one for light on dark (windows, foam, snow). stroke length 60 to 120, width 12 to 26; angle for ground and walls, follow:true for round things. rough over 0.6 breaks the edge as a dry brush does; use it for ripples too.
- oil: raw ridged strokes for skies, fields, water: length 40 to 90, width 9 to 18, show 0.8 to 1. into looks its best here. Things under 15 units drown in it.
- wash: skies and distance with bleed 0.3 to 0.6, vary 0.6, and stroke {length 400, width 90, angle 0, show 0.35} for brush lanes; inside a drawn line bleed 0, edge 0.6.
- ink: solid blacks; with stroke {length 200, width 26, show 1} and grain 0.8 a dry brush. crayon: grain 0.4 to 0.6, 0.3 on big skies. pencil: grain 0.35. marker: straight bands, for walls and floors. spray: mist, night air, a glow. flat: lino, screen print.
- paper: few big sheets, no line; each throws its own thin shadow.
A soft-edged light: gouache with bleed 0.5 and glow 1, drawn a third too big (soft edges fade inward), a small hard one in its middle. into on ink, flat and paper breaks up in grain instead of fading.

## Movement
moves: [{do, by, on:{of, from, to, every, phase, ease}}]. do: x, y (units), turn (degrees), size, wide, high (times 1+by), lean (shear, 0.2 is a lot), fade (opacity from faint, or 1, to that + by), light (glow), drawn (0..1 painted on in the order of its shapes), along (0..1 of the item's "path"; on clock it goes round and round).
of: wind, sway, step (-1..1); gust, beat, bar, kick, snare, hat, bass, level, intensity, tension, release (0..1); story (exactly the share of the song gone by), rise, peak, fall, turns, chorus (0..1, only ever forward); shot, here (0..1 through the shot, the part); clock with every:seconds (-1..1); word, line. from/to: the stretch of it mapped to 0..1. phase: later by that part of a turn. ease: line, soft, in, out, spring.
Everything light in weight breathes on wind (grass 0.3, boughs 0.08, curtains 0.02, steam 0.2 lean), at different phases. ONE thing answers the beat, small (a lamp turning 0.7 degrees on sway, a flame's height on beat). Walls and furniture never move. No thing pulses in size on the kick.
What lasts: 2 to 4 things that change once and stay, on story, at different moments, each visible in a small still: {"do":"fade","by":1,"on":{"of":"story","from":0.5,"to":0.51}} with faint:0 for what arrives, by:-1 for what goes. One of them changes the LIGHT of the whole picture (the shadow layer draws back, the tree is lit, night falls between the walls and the windows). The last frame must not be mistakable for the first.
when: {of, from, to}: only there while it is over a half. enter: fade, drawn, grow, cut.

## Shots
4 to 8. {id, size 1 (widest) to 5 (a detail), serves, during?:[from,to], from:{hold:[x,y,w,h], sit?, tilt?, into?}, to:{…}, tall?:{from,to}, move: even|creep|settle}.
hold is the box of the page that must be seen, x,y its top left corner. The frame grows round it until it fits, so a wide frame shows more at the sides of a tall box. In the middle of a shot every layer stands exactly as you drew it. from and to differ by 5 to 15% of the box (more reads as a lurch); into 0.1 to 0.2 steps forward past near things. Keep every hold inside x -1300..1300, y -650..650.
Compose for each: one at size 1 showing the whole place, one or two of the subject at 2 or 3, two real details at 4 or 5 where you have drawn enough to be looked at (a cup and its shadow, the crow, one window), one mostly calm (sky, wall, window) for quiet singing. A detail shot magnifies: at a box 200 high a shape 10 wide is as big as a hand.
The camera picks by the mood of the music and knows nothing of the story. So give "during" to every shot that is only right for part of the song, as shares of it (0 the start, 1 the end): the shot of a patch that is painted later stops when the paint is there; a detail or an empty wall never covers the time when the people do the thing the video is about. In each part this place plays, at least two shots must be free, and both must show what happens there.
Give "tall" whenever the box is wider than high: about 300 x 530 round the subject, or the upright frame shows a thin strip of it. If two things make the shot (two cups, a chair and a telephone), the tall box holds BOTH, one above the other or overlapping, or moves from one to the other. Never put what matters at the edge of a box.
Each shot differs from the others in size by half again or shows another place: two nearly equal wide ones are one shot. A wide box over 1050 across cannot fit a square frame.

## What goes wrong, and the cure
- All middle tones: make the sky or the wall much darker or lighter than the thing in front of it, and add the shadow layer.
- Even spacing, even sizes: move two things together until they overlap, take one out, make one three times bigger.
- Things floating: shadow at the foot, overlap, one ground line.
- Flat stage scenery, all face on: turn one thing three-quarters, let something near be cut off by the frame.
- Blobs: ragged edges, holes through them, a direction to all the marks.
- Everything glows: at most three glowing things.
- Lettering: none, ever. No letters, no numbers, no squiggles for them. You draw what the words are written on; the program writes them.
- A line of the drawing running exactly along another edge, or two tips just touching: overlap them clearly or part them clearly.
- A pretty symmetrical card: put the subject off centre by 60 to 150, lean something, leave one side empty.
- Something that travels: work out where it is a third and two thirds of the way, and that it does not stop exactly behind another thing.
- A shot of something that later leaves: compose it with a second thing that stays.
- Two layers both opaque and full-size: the upper one hides the lower. Only the back layer fills the page.
- A child item placed in page coordinates inside a parent that already has "at": it lands twice as far away.

## Budget
Up to 16 layers, 260 items, 1400 shapes, 160000 path characters, 32 moves an item, many n 400, shader 8000 characters. A good set uses 45 to 90 items and 90 to 220 shapes, 12000 to 22000 characters of path: most of them on the subject and what is near it.
Write the numbers whole (no decimals) in paths. Check before you answer: is the darkest dark beside the lightest light at the subject? does a tall frame (x -281..281) hold a picture by itself? does every colour and paint name exist in the style?`;

/** what to look for when Claude is shown a sheet of its own set */
export const PAINTED_REVIEW = `Look at the sheet as a hard art director who has seen ten thousand stock illustrations. Answer from what is on the sheet, not from what you meant.
1. Shrink it in your mind to a stamp. Are there three clear patches, dark, middle and light, and does the subject sit where they meet? If it is all middling: darken or lighten a whole region.
2. Is there a shadow layer: one shape of dark over everything the light does not reach? If every object is lit alike, it is missing: add it.
3. Can a stranger name the subject from its outline? Name each large shape; the ones you can't name are redrawn or taken out.
4. Stock look: evenly spaced or equal-sized things, cloud-shaped leaves, tubes for trunks and roads, perfect ovals, a level horizon, outlines on some things only, everything face on, everything apart from everything else. Each of these is redrawn.
5. Broken things: a layer hiding what is behind it, an edge of the painting showing, something floating with no shadow, a child far from its parent, a hole where the outside is missing, a colour that jumps out by accident, wrong scale between a door, a chair and a cup.
6. Is there anything that looks like writing? Take it out. Is what the words will be on calm, whole, and clearly darker or lighter than they are?
7. Each shot: is it a picture by itself? What does it cut through? Is a detail shot just big empty shapes? In the tall frames, is the subject large and whole?
8. First frame against last: can you tell them apart at stamp size? Is anything that changed half way now broken (marks that merged, a hole, a shot with nothing left in it)?
9. Is it this song's style, in every shape, or did some things fall back to plain vector?
Fix the two or three worst things by redrawing whole items or layers, boldly. Do not polish. Say "good" only if you would hang the first frame on a wall.`;
