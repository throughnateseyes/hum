/** How to draw people and animals that move (src/painted/format.ts): the text Claude reads before it draws. Every number in it was drawn, rendered and looked at (src/dev/paintedPeople/). */
export const PEOPLE_GUIDE = `# People and animals

You draw blind, so draw in the ways that survive it: one big simple outline, a head placed by numbers, hands put away, joints that can't tear. Charm is weight, a lean, one exaggeration and one particular thing.

## First, who and how
Before any path, decide in words: age and build; what the body is doing and which way its weight goes; the one thing exaggerated (a huge coat, a long nose, a stoop, big shoes); the outline as one shape (a C thrown back, an S, a wedge into the wind, a pear, a comma).
- Never the default person: young, slim, upright, front on, arms at the sides. Two together differ in height, width and outline.
- Never the flat office-poster person: tiny head, noodle arms, long legs, perfectly smooth curves. Clothes have corners, weight, creases.
- Clothes are never the colour of flesh, nor near it: a tan suit reads as a bare body. Say it is cloth: collar, cuffs, hem, in another tone. The face differs in value from what is behind it.

## Proportions: a grown person 600 tall, feet on y 0
Seven heads: head 85 to 95 (crown -600, chin -510), shoulders -480, waist -340, hip -300, knee -150. Shoulders 130 to 150 across from the front, 90 to 110 in profile. Six heads is warmer, five a storybook, eight grand and cold. A child of five: 330 tall, four heads, no neck, belly forward. Old: 540 tall, head 30 to 50 forward of the chest, back a curve. Heads come out too small.

## The body, in this order
1. Line of action: one curve from the weight-bearing foot through the hip to the head. If it is vertical and straight, bend it: head 30 to 80 off the feet, hips the other way. The head is over the foot that carries the weight, unless they walk, lean or fall.
2. Clothes, not anatomy: ONE closed shape for coat, dress or jumper with trousers' top, from neck to hem, 10 to 16 points. Don't cut it at the waist: a body in two halves looks like a doll.
3. Legs come out from under the hem already begun 40 higher, tapering 40 wide to 26. Feet are wedges 60 long, both pointing the way the body faces. Bare legs narrow at knee and ankle.
4. Neck and collar: the head sits IN the shoulders. A short slanting trapezium from inside the coat to inside the head, of which no more than a quarter of a head shows, less when old, cold or bent. Shoulders begin at once below it, sloping. A scarf, collar or hair over the join hides all that is hard.
5. Three to six inner marks: the front edge, two creases from a joint, a pocket, a hem.
6. Shading: \`shade\` 0.4 to 0.7 on limbs, sleeves, heads, or one darker shape down the side away from the light, a quarter to a third of the form.
7. Of the style's paints pick the one that covers: opacity 1, grain under 0.4, rough 0.1 to 0.2, bleed under 0.1. Gouache is safest. A wash: vary under 0.35, an ink line on top. Oil on a face: strokes 25 to 45 long, 6 to 10 wide. Eyes and mouths in oil, crayon or spray get lost: use the line, or a gouache or flat paint. Marker for clothes and hair, not faces. Paper: few large pieces, no line.
**Outlines.** Fill the whole closed shape without a line, then draw the line as separate OPEN paths: the front edge, the back edge. No line at the neck, the armhole, the hem on the ground side, the top of a sleeve. Weight 1.3 to 1.8 outside, 0.6 to 0.9 inside, 0.4 to 0.6 in a face.

## Heads: a kit, 100 units tall
Own (0,0) at the top of the neck, the pivot of the head; facing right (use \`flip\` for left). Change it (longer, squarer, rounder) but keep the relations.
**Three quarters** (the best all-round view). Head: M -36 -66 C -38 -98 -10 -116 16 -112 C 36 -108 43 -94 41 -78 C 40 -73 37 -70 38 -67 C 42 -58 42 -52 39 -44 C 36 -31 30 -16 19 -11 C 12 -8 5 -9 -3 -14 C -18 -22 -33 -36 -36 -66 Z. The middle of the face is NOT the middle of the head: it runs at x 20. Eyes on y -64: near one centred x 0 (half-width 10), far one x 31 (half-width 7), almost touching the far edge. Nose: M 19 -69 C 20 -61 28 -53 31 -46 C 31 -41 25 -40 20 -42. Mouth centred x 20, y -31, from 8 to 30. Brows y -78, not high arches. Ear x -34, from y -66 to -42. Line only the far cheek and jaw.
**Profile** (the strongest far off, and for two people). M 12 -112 C 28 -108 35 -96 34 -82 C 34 -79 35 -78 36 -75 [nose] C 46 -40 46 -38 43 -37 C 45 -35 45 -33 42 -32 C 40 -30 40 -28 41 -26 C 41 -21 36 -18 29 -19 C 16 -21 4 -26 -4 -36 C -22 -44 -36 -60 -34 -80 C -32 -104 -10 -116 12 -112 Z. One eye at x 25, y -73, a sideways V or a bead at its front, never a whole almond; brow above it at y -85; ear at x -10, from -70 to -50, far behind the eye; the mouth's line from x 43 back to x 34 only. The [nose] is the person, a different one for each: long C 41 -67 48 -58 54 -51 C 56 -48 52 -46 45 -46 C 42 -45 42 -44 43 -42; button C 37 -68 40 -63 46 -62 C 51 -60 50 -53 45 -51 C 42 -50 42 -46 43 -42; hooked C 44 -76 52 -70 54 -58 C 55 -50 54 -45 50 -44 C 47 -47 42 -46 43 -42; broad C 36 -70 38 -64 44 -57 C 50 -54 50 -46 44 -45 C 42 -45 42 -44 43 -42.
**Back view**: the hair as one shape, 90 wide, a wedge of nape under it, the rim of one ear.
**Front view** is the stiffest, a body from the front is a block. Turn both to three quarters. If it must be: head tipped 8 to 15, hair over one side, shoulders sloping one way and hem the other, weight on one foot, one arm hidden.
**Eyes.** For figures under 700 tall: a bead 3 by 4, or a closed lid, one short curve. Close to: the upper lid is a heavy line that cuts off the top quarter of the iris, the iris large and touching the lower lid, a sliver of white each side, a faint crease above. A whole round iris with white all round it is fright. Both irises look the same way. Mouth: one uneven line, longer on the near side. No teeth, no row of lashes, no two round pink cheeks. A blush is one thin wash (opacity 0.3, bleed 0.4) high up, just under the eyes; strong or low it is a moustache. No thin paint, no blush.
**Glad, or not.** A short level mouth reads as glum, so choose the feeling and draw it. Glad: eyes shut upward, M 19 -70 C 21 -76 28 -76 31 -70, brows lifted 4, head tipped back 6, mouth M 44 -37 C 38 -32 30 -35 26 -43 (three quarters: M 4 -36 C 9 -24 26 -22 32 -33). Laughing: head back 12, mouth a dark wedge M 44 -37 L 25 -43 C 26 -31 35 -26 42 -30 Z. Amused: one end of the mouth up, one brow up, eyes sideways at the other person. Sad is in the neck and back, not the mouth.
**No features**: the hair says where they look, the tilt says the rest.
**Hair** is one mass bigger than the skull by 8 to 14 all round, with a parting or an edge cut at an angle across the brow, plus one to three loose strands that start INSIDE the mass and lie along its flow: a pointed tuft standing up from the crown is a horn. In profile the fringe lies ON the forehead, 3 to 6 outside the brow, no gap. Order: hair behind (earlier item), neck, face, features, hair in front. They must overlap: no sky between.
**Big faces** (a face 400 or more tall): the kit times 4 or 5, tilted 5 to 12 degrees; hair in 6 to 10 shapes, a few strands lighter; shadow under the jaw.

## Hands
Best put away: pockets, long cuffs, mittens, folded arms, behind a back. Else one of these, 100 long from the wrist at (0,0): on a figure 600 tall size 0.6, always a cuff over the wrist.
- Hanging: M -16 0 C -18 14 -25 26 -26 42 C -27 60 -25 78 -19 90 C -14 98 -4 101 3 98 C 12 95 17 86 19 74 L 21 58 C 26 54 32 46 34 38 C 35 30 28 28 24 34 C 20 38 17 30 16 0 Z.
- Open, waving, reaching (turn 180 for up): M -16 0 C -18 16 -27 28 -27 46 L -34 72 C -35 82 -25 84 -22 76 L -15 58 L -16 90 C -15 99 -4 99 -3 90 L 0 60 L 5 93 C 7 101 17 100 17 91 L 14 57 L 25 80 C 29 88 38 84 36 75 L 28 44 C 36 40 45 34 50 27 C 54 19 46 14 40 20 C 32 26 23 22 18 12 L 15 0 Z.
- Lying flat on y 0, patting, resting: M 0 -25 C 16 -31 34 -33 50 -29 C 66 -24 84 -15 98 -8 C 104 -4 102 2 95 2 L 40 2 C 34 7 26 7 22 2 L 0 0 Z, a thumb line M 30 -14 C 40 -11 50 -5 58 2.
- Holding a stick, brush, handle at x 0, wrist at the left: thumb first, M -34 -22 C -28 -42 -14 -54 -2 -52 C 6 -50 5 -41 -3 -39 C -12 -36 -13 -30 -14 -22 Z, then the thing, then the fingers over it, M -36 -28 C -10 -36 8 -34 15 -28 C 21 -23 19 -16 13 -15 C 21 -13 21 -3 14 -2 C 20 1 19 11 12 12 C 17 16 13 24 5 24 C -8 26 -22 24 -36 18 Z, three short lines in from the notches.
- Round a cup: the cup, then a mitten from each side, a strip of cup between; forearms are wedges on the table. Hand in hand: arms in a V, a mitten, over it the other's four fingers as capsules.
**Arms** never hang straight at the side: they bend, and the hand rests on something (hip, knee, table, pocket, the other person). Elbow out, hand to the hip or pocket, one shape from the shoulder: M -20 -6 C -8 -26 18 -22 24 -2 C 20 34 2 64 -12 92 C 4 112 22 134 42 150 L 24 176 C -8 158 -42 128 -60 100 C -50 62 -36 26 -20 -6 Z.

## Two people together
One outline with two heads: they overlap by a quarter to a third of a body, and only the outer edges are lined. Heads at different heights; two faces either touch or are clearly apart. A head laid on a chest or shoulder overlaps it by a third, face turned in, and no neck shows: hair and collar meet. Their clothes differ in colour and in value. Embrace in profile: taller coat, shorter coat over it, taller head bent 15, smaller head tucked under the chin facing in, the smaller one's arm, LAST the taller's arm across the smaller's shoulders. Each arm one bent shape 45 wide, one high, one low, never two logs side by side. From behind: two backs overlapping, one head tipped 15 to 25 onto the other's shoulder.

## Small figures in a place
Under 150 tall: 5 to 9 shapes, no face, head a sixth of the height, legs one shape, the outline and the lean say it all. Darker or lighter than what is behind, and standing ON something: a dark touch under the feet. Door 210, person 180.

## Joints that never tear
- Children are painted over their parent's own shapes. So a person is an item with NO shapes, whose items go: far arm, hair or scarf behind, far leg, near leg, coat, head, collar, near arm. An arm behind the body is an earlier item, never inside the body.
- \`at\` is where the joint sits in the parent; draw the part from its joint at (0,0), hanging STRAIGHT DOWN, then pose it with \`turn\`. Positive turn is clockwise: a hanging limb swings to the LEFT, a head tips to the RIGHT. Facing right, forward is negative for thigh, upper arm and elbow; a knee bends positive; looking down is positive. A head thrown back is turned -15 to -30, neck leaning with it, throat showing.
- Both parts are round where they meet, as wide and the same colour: upper arm M -15 0 C -15 -20 15 -20 15 0 C 17 40 13 76 11 104 C 11 118 -11 118 -11 104 C -13 76 -17 40 -15 0 Z, forearm at [0,104] beginning M -11 0 C -11 -14 11 -14 11 0. Sleeves 50 to 60 wide.
- A bare arm on a dress needs a short sleeve in the dress's colour over the shoulder, as the arm's child.
- Tails, scarves, coat ends: rounded root on the pivot, 25 inside the body, drawn before it, still inside at both ends of the swing.
- Joints show as balls when a paint gathers at its edge or each part is shaded apart: on limbs a paint with a low \`edge\`, and one light running over the join.
- Things held are a child of the forearm, turned back upright by the sum of the turns above.
- Every part goes on 20 to 40 under its neighbour.

## Moving
Small numbers for people at rest, big ones for a dance or a run. The body is slow; loose ends answer later the farther they hang from the root: phase 0.1, 0.2, 0.35.
- Breath: coat, pivot at the hem: {do high, by 0.012, on {of clock, every 4.2}}. Two people: 3.7 and 4.5.
- Blink: the eyes, pivot at eye height: {do high, by -0.9, on {of clock, every 5.1, from 0.98, to 0.99}}. Big eyes: an item "lids" (skin shape, one curved line) with when {of clock, every 5.2, from 0.984, to 0.988}, enter cut.
- A look: head {do turn, by 6, on {of clock, every 9, from 0.3, to 0.8, ease soft}}.
- Wind: hair, scarf, coat ends {do turn, by 6 to 9, on {of wind, phase 0.1 to 0.35}}; skirts {do lean, by 0.08, on {of wind}}, the pivot at the waist. The body doesn't.
- Once, for good: a head laid on a shoulder: head {do turn, by 20, on {of here, from 0.3, to 0.8, ease soft}} and its body {do turn, by 5, on {of here, from 0.15, to 0.7, ease soft}}, pivot at the hip. Long hair stays hanging: its length is a child of the head that turns back by nearly as much.
- Walk, facing right, a foot on every beat (\`step\` is +1 on one beat, -1 on the next): near thigh {turn, by -26, on step}; its shin, child at the knee, {turn, by 58, on {of step, phase 0.75, from 0, to 1}}; far thigh the same with phase 0.5, far shin phase 0.25; near arm {turn, by 18, on step} (against its own leg), far arm by -16; whole figure {y, by 7, on beat}; coat {turn, by 1.6, on {of step, phase 0.1}}. Under a long coat only the lower legs show: easier. Run: thigh 44, shin 84 at phase 0.68, body tipped 12 forward, arms bent. To travel, the parent moves x over \`here\`.
- Dance: weight on one foot, whole figure {turn, by 5, on sway}, pivot at that foot; arms {turn, by 20, on {of sway, phase 0.1}}, forearms by 24 phase 0.2, head by 9 phase 0.2, hair phase 0.35, skirt {lean, by 0.16, on {of sway, phase 0.25}}.

## Animals
Outline first again. Dog: a bean 250 long on four tapering legs, head a wedge with a square nose, ear a hanging leaf, tail from the top of the rump; diagonal legs swing together (step, by 24, phases 0 and 0.5). Cat from behind: a pear, ears as corners of the head, tail to one side. Bird flying: body a drop with a small beak and a forked tail; far wing before the body, near wing after it, both drawn raised from a root 80 wide, {do high, by -0.85, on {of step, from -1, to 1}} (never past -1: it vanishes), body {y, by 14, on {of step, phase 0.25}}. Rough fur is a few long strokes lying the way it grows, at chest, rump and elbow: a row of points is a saw, and along the jaw it is teeth. Eyes are small beads. No smiles, no eyebrows.

## What goes wrong
An icon: symmetrical, every edge lined, every curve smooth. A doll: cut at waist, neck and wrists. A dead pose: upright, both arms alike. A limb that flies off: drawn in place, not at (0,0). Hair like a helmet: break its edge once, let it cover part of the face.

## One whole figure
An old man with a plant, 560 tall (an ink line, one opaque paint). Never reuse him.
{"id":"grandfather","items":[{"id":"legs","shapes":[
{"d":"M -58 -190 L 46 -190 C 48 -110 42 -60 38 -20 L 4 -20 C 2 -60 0 -90 -6 -124 C -12 -80 -16 -50 -18 -16 L -54 -16 C -60 -70 -62 -120 -58 -190 Z","fill":{"colour":"dark","paint":"body"}},
{"d":"M -58 -24 L -16 -24 C -14 -12 8 -14 10 0 L -60 0 Z M 0 -26 L 40 -26 C 42 -12 66 -14 68 0 L -2 0 Z","fill":{"colour":"brown","paint":"body"}}]},
{"id":"head","at":[34,-420],"turn":8,"moves":[{"do":"turn","by":6,"on":{"of":"clock","every":9,"from":0.3,"to":0.8,"ease":"soft"}}],"items":[{"id":"face","shapes":[
{"d":"M -26 -30 L 16 -22 C 14 -4 20 8 26 20 L -40 24 C -30 6 -26 -10 -26 -30 Z","fill":{"colour":"skinDark","paint":"body"}},
{"d":"M -36 -66 C -38 -98 -10 -116 16 -112 C 36 -108 43 -94 41 -78 C 40 -73 37 -70 38 -67 C 42 -58 42 -52 39 -44 C 36 -31 30 -14 19 -9 C 12 -6 3 -7 -5 -12 C -22 -20 -35 -36 -36 -66 Z","fill":{"colour":"skin","paint":"body","shade":0.4}},
{"d":"M 38 -67 C 42 -58 42 -52 39 -44 C 36 -31 30 -14 19 -9 C 12 -6 3 -7 -5 -12","line":{"colour":"dark"}},
{"d":"M 17 -70 C 20 -62 36 -54 37 -47 C 37 -39 24 -38 18 -42 C 13 -52 13 -62 17 -70 Z","fill":{"colour":"skinDark","paint":"body"}},
{"d":"M 17 -70 C 20 -62 36 -54 37 -47 C 37 -39 25 -38 18 -42","line":{"colour":"dark"}},
{"d":"M 20 -40 C 8 -44 -8 -38 -14 -24 C -2 -28 10 -26 20 -30 C 28 -26 34 -28 40 -26 C 40 -36 32 -42 20 -40 Z","fill":{"colour":"white","paint":"body"}},
{"d":"M -12 -76 C -4 -84 6 -83 12 -77","line":{"colour":"white","weight":2.2}},
{"d":"M 26 -78 C 31 -83 36 -82 40 -77","line":{"colour":"white","weight":2}}]},
{"id":"eyes","at":[14,-63],"moves":[{"do":"high","by":-0.9,"on":{"of":"clock","every":5.1,"from":0.98,"to":0.99}}],"shapes":[
{"d":"M -13 -3 a 3 4 0 1 0 0.1 0 Z M 18 -4 a 2.6 3.8 0 1 0 0.1 0 Z","fill":{"colour":"dark","paint":"body"}}]},
{"id":"cap","shapes":[
{"d":"M -44 -78 C -50 -112 -16 -130 16 -124 C 40 -119 48 -104 45 -88 C 20 -98 -20 -94 -44 -78 Z","fill":{"colour":"brown","paint":"body","shade":0.5}},
{"d":"M 6 -96 C 26 -98 50 -94 62 -82 C 48 -80 24 -82 8 -86 Z","fill":{"colour":"dark","paint":"body"}}]}]},
{"id":"body","at":[-6,-170],"moves":[{"do":"high","by":0.012,"on":{"of":"clock","every":4.2}}],"shapes":[
{"d":"M -30 -262 C -76 -244 -98 -150 -90 -30 C -88 4 -74 14 -44 16 L 52 14 C 88 4 98 -50 90 -110 C 82 -170 74 -236 52 -258 C 26 -272 -4 -272 -30 -262 Z","fill":{"colour":"coat","paint":"body","shade":0.6}},
{"d":"M -34 -260 C -76 -244 -98 -150 -90 -30 C -88 4 -74 14 -44 16","line":{"colour":"dark","weight":1.3}},
{"d":"M -34 -264 C -8 -240 30 -240 56 -258 C 58 -272 50 -280 40 -282 C 16 -272 -8 -274 -28 -284 C -38 -280 -38 -272 -34 -264 Z","fill":{"colour":"accent","paint":"body"}}]},
{"id":"arm","at":[-34,-398],"turn":10,"moves":[{"do":"turn","by":1.5,"on":{"of":"clock","every":4.2,"phase":0.1}}],"shapes":[
{"d":"M -28 0 C -30 -34 28 -36 30 0 C 34 40 30 80 25 108 C 20 128 -18 128 -24 108 C -30 80 -32 40 -28 0 Z","fill":{"colour":"coat","paint":"body"}},
{"d":"M -28 0 C -32 40 -30 80 -24 108 C -20 124 0 128 14 122","line":{"colour":"dark","weight":1.2}}],"items":[{"id":"forearm","at":[0,106],"turn":-104,"items":[{"id":"pot","at":[8,106],"turn":94,"shapes":[
{"d":"M 0 -44 C -30 -60 -34 -96 -18 -110 C -6 -96 0 -76 2 -58 C 6 -92 22 -118 44 -120 C 46 -92 30 -62 6 -44 Z","fill":{"colour":"leaf","paint":"body"}},
{"d":"M -30 -46 L 34 -46 L 24 12 L -20 12 Z","fill":{"colour":"accent","paint":"body","shade":0.5}}]}],"shapes":[
{"d":"M -8 88 C -20 98 -20 118 -6 126 C 8 130 18 120 18 104 L 12 88 Z","fill":{"colour":"skin","paint":"body"}},
{"d":"M -22 0 C -22 -26 22 -26 24 0 C 26 40 22 70 18 96 L -14 96 C -20 70 -24 40 -22 0 Z","fill":{"colour":"coat","paint":"body"}}]}]}]}`;
