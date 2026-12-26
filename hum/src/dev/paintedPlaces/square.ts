/** A snowy square at dusk, seen from an attic. Cut paper: every shape is one flat colour with a scissor edge; depth is one sheet lying on another. */
import type { PaintedSet, Style } from '../../painted/format';
import { s } from './hand.ts';

const style: Style = {
  name: 'Scissors: cut paper at dusk',
  manner:
    'Everything is cut from flat coloured paper with scissors: straight snips and long lazy curves, no gradients, no texture inside a shape, no drawn outlines. A thing turns from the light by changing to another sheet along a hard edge. Houses lean a little, nothing is quite parallel. Light is cut from yellow paper too.',
  people: 'A coat cut as one leaning triangle, a round head with no face, a scarf as one bright snip, legs as two short tabs. Small, in twos and threes.',
  paper: { colour: '#cfc6dd', kind: 'smooth', grain: 0.15 },
  colours: {
    peach: '#f3b79a', rose: '#c77f98', violet: '#6b5a94', cobalt: '#3a3f7d', navy: '#22254f', snow: '#e9e6f2', lilac: '#b9b2d6', shade: '#8d88bd', pine: '#1f4a45', pineLit: '#3c7a5e', brick: '#9a3f4c', plum: '#5b2f55', honey: '#ffc65c', cream: '#fff0c2', scarlet: '#df4b3c',
  },
  paints: {
    sheet: { kind: 'paper', opacity: 1, grain: 0.12, rough: 0.08, edge: 0.45, vary: 0.05 },
    snip: { kind: 'paper', opacity: 1, grain: 0.05, rough: 0.05, edge: 0.2 },
    tissue: { kind: 'paper', opacity: 0.5, grain: 0.05, rough: 0.05, edge: 0 },
  },
  line: { kind: 'none', width: 2, taper: 0, wobble: 0, dry: 0 },
  shade: { kind: 'none', colour: 'navy', strength: 0 },
  boil: { rate: 0, amount: 0 },
  steps: 12,
};

/** a figure from above: legs, coat, scarf, head */
const coat = (colour: string, scarf: string) => [
  s('M-9 0L-7 -10H-1L-2 0Z M3 0L2 -10H8L10 0Z', 'navy', 'snip'),
  s('M-15 -8L-5 -44L6 -45L17 -7L2 -5Z', colour, 'snip'),
  s('M-6 -46L8 -47L9 -40L16 -30L10 -29L4 -39L-6 -39Z', scarf, 'snip'),
  s('M-8 -55C-8 -66 9 -67 9 -55C9 -45 -8 -45 -8 -55Z', 'navy', 'snip'),
];

/** one fir bough reaching left: the green with a snipped fringe, and the snow lying along its back */
const bough = (green: string) => [
  s('M0 0C-30 26 -80 44 -130 46L-112 54L-120 66L-92 62L-92 78L-66 68L-58 84L-38 70L-24 82L-12 62L8 68C14 40 10 16 0 0Z', green, 'sheet'),
  s('M0 0C-30 26 -80 44 -130 46C-98 53 -70 50 -50 42L-42 50L-26 35L-12 38L0 18Z', 'lilac', 'snip'),
];

const set: PaintedSet = {
  id: 'square',
  name: 'The square, first snow',
  what: 'A small town square from an attic window at dusk: crooked houses round it, a great dark tree in the middle, people crossing the snow.',
  changes: 'Windows come on house by house, and halfway through the song the tree is lit, for good, and turns the snow gold round it.',
  light: { from: [60, 60], colour: 'honey', dark: 'navy', strength: 0.4 },
  air: { colour: 'violet', amount: 0.3 },
  layers: [
    // the sunset is strips of paper, and through the song they are let down behind the hills
    { id: 'sky', z: 30, air: 0, kind: 'drawn', items: [
      { id: 'night', shapes: [s('M-1700 -900H1700V200H-1700Z', 'navy', 'sheet'), s('M-1700 -700L-820 -660L-100 -712L640 -650L1700 -690V200H-1700Z', 'cobalt', 'sheet')] },
      { id: 'violet', moves: [{ do: 'y', by: 90, on: { of: 'story' } }], shapes: [s('M-1700 -590L-900 -550L-200 -610L500 -540L1100 -580L1700 -530V200H-1700Z', 'violet', 'sheet')] },
      { id: 'rose', moves: [{ do: 'y', by: 130, on: { of: 'story' } }], shapes: [s('M-1700 -480L-1000 -450L-420 -500L200 -442L760 -480L1700 -420V200H-1700Z', 'rose', 'sheet')] },
      { id: 'peach', moves: [{ do: 'y', by: 90, on: { of: 'story' } }], shapes: [s('M-1700 -400L-1100 -372L-500 -410L80 -366L640 -392L1700 -340V200H-1700Z', 'peach', 'sheet')] },
    ] },
    { id: 'hills', z: 7, air: 0.1, kind: 'drawn', items: [{ id: 'cut', shapes: [
      s('M-1700 -300L-1240 -392L-900 -340L-560 -420L-180 -350L160 -372L520 -430L900 -350L1240 -400L1700 -330V200H-1700Z', 'violet', 'sheet'),
      s('M-900 -340L-560 -420L-470 -400L-600 -372L-640 -340L-760 -330Z M160 -372L520 -430L640 -404L520 -384L440 -352L300 -350Z', 'lilac', 'sheet'),
    ] }] },
    // the far side of the square, face on
    { id: 'far-row', z: 0.9, air: 0.12, kind: 'drawn', items: [
      { id: 'fronts', shapes: [
        s('M-446 -40V-214L-372 -296L-298 -212V-40Z', 'plum', 'sheet'),
        s('M-300 -40V-262L-166 -254V-40Z', 'cobalt', 'sheet'),
        s('M-170 -40V-206L-92 -284L-18 -202V-40Z', 'brick', 'sheet'),
        s('M-20 -40V-236L128 -244V-40Z', 'violet', 'sheet'),
        s('M232 -40V-214L372 -206V-40Z', 'navy', 'sheet'),
        s('M154 -40V-424L244 -428V-40Z', 'cobalt', 'sheet'),
        s('M208 -40V-426L244 -428V-40Z', 'navy', 'sheet'),
        s('M366 -40V-190L434 -268L506 -186V-40Z', 'plum', 'sheet'),
      ] },
      { id: 'snow-roofs', shapes: [
        s('M-460 -206L-372 -306L-284 -204L-300 -200L-372 -282L-444 -198Z', 'snow', 'sheet'),
        s('M-312 -258L-288 -318L-182 -312L-156 -250Z', 'lilac', 'sheet'), s('M-312 -258L-290 -312L-236 -309L-250 -254Z', 'snow', 'sheet'),
        s('M-182 -198L-92 -294L-4 -194L-20 -190L-92 -270L-168 -190Z', 'snow', 'sheet'),
        s('M-30 -232L-8 -290L112 -298L138 -240Z', 'lilac', 'sheet'), s('M-30 -232L-10 -286L44 -290L36 -236Z', 'snow', 'sheet'),
        s('M224 -210L246 -262L356 -256L382 -202Z', 'snow', 'sheet'),
        s('M142 -418L198 -572L256 -422Z', 'violet', 'sheet'), s('M142 -418L198 -572L190 -420Z', 'snow', 'sheet'),
        s('M354 -182L434 -278L518 -178L502 -174L434 -254L368 -174Z', 'snow', 'sheet'),
        s('M-256 -312V-346H-232V-311Z M64 -294V-330H90V-296Z', 'brick', 'sheet'), s('M-260 -344L-256 -354L-230 -353L-228 -343Z M60 -328L66 -339L92 -337L94 -327Z', 'snow', 'sheet'),
      ] },
      { id: 'clock', shapes: [s('M176 -380C176 -402 220 -404 221 -381C222 -358 176 -358 176 -380Z', 'cream', 'snip', {}, { glow: 0.35 }), s('M197 -396L201 -396L200 -380L211 -374L209 -371L196 -379Z', 'navy', 'snip')] },
    ] },
    // night falls between the walls and their windows
    { id: 'night-far', z: 0.9, air: 0, kind: 'drawn', items: [{ id: 'blue', faint: 0, moves: [{ do: 'fade', by: 0.95, on: { of: 'story', from: 0.12, to: 0.48 } }], shapes: [s('M-1700 -300L-900 -340L-560 -420L-180 -350L130 -372L198 -572L260 -372L520 -430L900 -350L1700 -330V0H-1700Z', 'navy', 'tissue')] }] },
    { id: 'far-panes', z: 0.9, air: 0, kind: 'drawn', items: [
      { id: 'panes-dark', shapes: [s('M-420 -170h30v40h-30Z M-354 -170h30v40h-30Z M-420 -104h30v40h-30Z M-280 -222h28v38h-28Z M-214 -220h28v38h-28Z M-280 -150h28v38h-28Z M-214 -148h28v38h-28Z M-146 -168h28v36h-28Z M-72 -166h28v36h-28Z M4 -200h28v38h-28Z M76 -200h28v38h-28Z M4 -132h28v38h-28Z M256 -176h28v36h-28Z M320 -172h28v36h-28Z M396 -158h28v36h-28Z', 'navy', 'snip')] },
      { id: 'panes-1', shapes: [s('M-420 -170h30v40h-30Z M4 -200h28v38h-28Z M396 -158h28v36h-28Z', 'honey', 'snip', {}, { glow: 0.4 })] },
      { id: 'panes-2', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.18, to: 0.19 } }], shapes: [s('M-214 -220h28v38h-28Z M-280 -150h28v38h-28Z M320 -172h28v36h-28Z M76 -200h28v38h-28Z', 'honey', 'snip', {}, { glow: 0.4 })] },
      { id: 'panes-3', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.36, to: 0.37 } }], shapes: [s('M-354 -170h30v40h-30Z M-146 -168h28v36h-28Z M256 -176h28v36h-28Z', 'cream', 'snip', {}, { glow: 0.4 })] },
    ] },
    // the square, and the two rows that come towards us
    { id: 'ground', z: 0.25, air: 0, kind: 'drawn', items: [
      { id: 'snow', shapes: [
        s('M-1700 -64L1700 -56V900H-1700Z', 'shade', 'sheet'),
        s('M-404 -30L300 -34L470 20L640 170L800 360L940 640L700 760L-300 780L-960 600L-690 300L-470 110Z', 'lilac', 'sheet'),
        // what the houses keep the last light off
        s('M-430 -58L-280 -52L-350 70L-520 240L-640 480L-700 900H-1500L-900 440Z', 'violet', 'sheet'),
        s('M-430 -60L430 -52L452 -20L330 -26L300 -8L180 -20L60 -8L-60 -22L-200 -6L-300 -20L-420 -4Z', 'violet', 'sheet'),
      ] },
      { id: 'tracks', many: { n: 34, along: 'M620 420C480 330 330 300 200 250M-420 470C-330 380 -240 330 -150 270M360 40C260 80 180 110 120 160', spread: 5, size: 0.3, turn: 20, seed: 6 }, shapes: [s('M-5 0L-2 -4L5 -3L6 1L0 4Z M8 9L12 6L18 8L17 12L11 13Z', 'violet', 'snip')] },
    ] },
    { id: 'rows', z: 0.12, air: 0, kind: 'drawn', items: [
      { id: 'left-1', shapes: [s('M-562 -224L-690 -338L-800 -262L-800 60L-562 74Z', 'navy', 'sheet'), s('M-430 -270L-562 -224V74L-430 -60Z', 'violet', 'sheet'), s('M-420 -262L-514 -360L-704 -352L-572 -212Z', 'lilac', 'sheet'), s('M-704 -352L-572 -212L-566 -230L-690 -362Z', 'snow', 'sheet')] },
      { id: 'left-2', shapes: [s('M-721 -71L-895 -206L-1000 -120V238H-721Z', 'navy', 'sheet'), s('M-562 -153L-721 -71V238L-562 74Z', 'brick', 'sheet'), s('M-550 -146L-684 -262L-908 -218L-732 -58Z', 'lilac', 'sheet'), s('M-620 -240V-300L-584 -304V-226Z', 'plum', 'sheet'), s('M-626 -298L-618 -312L-582 -314L-578 -302Z', 'snow', 'sheet')] },
      { id: 'left-3', shapes: [s('M-924 -85L-1156 -270L-1400 -100V444H-924Z', 'navy', 'sheet'), s('M-721 -158L-924 -85V444L-721 238Z', 'cobalt', 'sheet'), s('M-706 -148L-886 -312L-1172 -284L-938 -66Z', 'lilac', 'sheet'), s('M-1172 -284L-938 -66L-930 -92L-1156 -292Z', 'snow', 'sheet')] },
      { id: 'left-4', shapes: [s('M-924 57L-1182 198V708L-924 444Z', 'plum', 'sheet'), s('M-908 68L-1140 -146L-1510 -60L-1200 222Z', 'shade', 'sheet')] },
      { id: 'right-1', shapes: [s('M430 -230L605 -151V108L430 -60Z', 'plum', 'sheet'), s('M418 -222L512 -320L756 -282L616 -138Z', 'shade', 'sheet')] },
      { id: 'right-2', shapes: [s('M605 -220L742 -342L800 -300L620 -100V108H605Z', 'navy', 'sheet'), s('M605 -220L830 -149V324L605 108Z', 'cobalt', 'sheet'), s('M590 -212L732 -354L1040 -336L844 -134Z', 'shade', 'sheet'), s('M590 -212L732 -354L760 -352L622 -202Z', 'snow', 'sheet')] },
      { id: 'right-3', shapes: [s('M830 -39L1080 77V564L830 324Z', 'brick', 'sheet'), s('M812 -28L1018 -230L1360 -170L1096 96Z', 'shade', 'sheet'), s('M930 -150V-226L976 -232V-190Z', 'plum', 'sheet'), s('M922 -222L932 -238L980 -244L984 -228Z', 'snow', 'sheet')] },
      { id: 'right-4', shapes: [s('M1080 -26L1330 64V804L1080 564Z', 'navy', 'sheet'), s('M1062 -10L1340 -280L1700 -240V100L1340 84Z', 'shade', 'sheet')] },
      { id: 'eave-shadow', shapes: [s('M-430 -262L-562 -214L-562 -196L-430 -246Z M-562 -143L-721 -60L-721 -36L-562 -124Z M-721 -148L-924 -70L-924 -40L-721 -124Z M430 -222L605 -140L605 -122L430 -208Z M605 -210L830 -136L830 -108L605 -190Z M830 -28L1080 90L1080 124L830 -2Z', 'navy', 'tissue')] },
      { id: 'panes-off', shapes: [s('M-446 -237L-480 -223L-480 -187L-446 -204Z M-512 -209L-546 -195L-546 -152L-512 -169Z M-446 -177L-480 -157L-480 -120L-446 -144Z M-512 -137L-546 -116L-546 -73L-512 -97Z M-446 -117L-480 -90L-480 -54L-446 -83Z M-512 -64L-546 -38L-546 5L-512 -24Z M-575 -111L-602 -95L-602 -39L-575 -58Z M-628 -79L-655 -63L-655 -1L-628 -20Z M-681 -48L-708 -32L-708 36L-681 17Z M-575 -15L-602 7L-602 62L-575 38Z M-628 28L-655 49L-655 111L-628 87Z M-681 71L-708 92L-708 160L-681 136Z M-738 -102L-772 -88L-772 -23L-738 -41Z M-806 -73L-839 -58L-839 13L-806 -5Z M-873 -43L-907 -28L-907 50L-873 32Z M-738 9L-772 30L-772 94L-738 70Z M-806 51L-839 72L-839 143L-806 119Z M-873 92L-907 113L-907 191L-873 167Z M-738 120L-772 147L-772 212L-738 181Z M-806 174L-839 201L-839 272L-806 242Z M-873 228L-907 255L-907 333L-873 303Z M-946 129L-988 156L-988 250L-946 219Z M-1032 182L-1074 209L-1074 313L-1032 281Z M-1118 236L-1160 262L-1160 375L-1118 344Z M-946 292L-988 327L-988 421L-946 382Z M-1032 362L-1074 397L-1074 501L-1032 461Z M-1118 432L-1160 467L-1160 580L-1118 540Z M452 -193L496 -169L496 -124L452 -152Z M539 -146L583 -123L583 -67L539 -95Z M452 -118L496 -86L496 -40L452 -77Z M539 -54L583 -22L583 34L539 -3Z M624 -173L661 -158L661 -103L624 -122Z M699 -143L736 -128L736 -66L699 -85Z M774 -114L811 -99L811 -30L774 -48Z M624 -80L661 -58L661 -4L624 -29Z M699 -37L736 -16L736 46L699 21Z M774 6L811 27L811 96L774 71Z M624 13L661 41L661 96L624 64Z M699 69L736 97L736 159L699 128Z M774 125L811 153L811 222L774 191Z M851 28L892 50L892 139L851 112Z M934 72L976 95L976 193L934 166Z M1018 117L1059 140L1059 247L1018 220Z M851 181L892 212L892 300L851 265Z M934 242L976 273L976 372L934 336Z M1018 304L1059 335L1059 443L1018 407Z M1101 55L1142 73L1142 167L1101 145Z M1184 91L1226 109L1226 211L1184 189Z M1268 127L1309 145L1309 254L1268 232Z M1101 219L1142 244L1142 339L1101 310Z M1184 269L1226 294L1226 396L1184 367Z M1268 319L1309 344L1309 453L1268 424Z M1101 384L1142 416L1142 510L1101 475Z M1184 447L1226 479L1226 581L1184 546Z M1268 511L1309 543L1309 652L1268 616Z', 'navy', 'snip')] },
      { id: 'smoke', at: [-602, -316], moves: [{ do: 'lean', by: 0.15, on: { of: 'wind' } }], shapes: [s('M-8 0L-14 -34L4 -60L-6 -92L18 -122L10 -150L40 -178L34 -142L44 -112L18 -86L28 -56L6 -30L10 0Z', 'lilac', 'tissue')] },
    ] },
    { id: 'night-near', z: 0.12, air: 0, kind: 'drawn', items: [{ id: 'blue', faint: 0, moves: [{ do: 'fade', by: 0.95, on: { of: 'story', from: 0.12, to: 0.48 } }], shapes: [s('M-1700 -400L-700 -366L-512 -362L-416 -262L-430 -62L430 -54L418 -222L512 -322L740 -356L1040 -338L1700 -300V900H-1700Z', 'navy', 'tissue')] }] },
    { id: 'near-panes', z: 0.12, air: 0, kind: 'drawn', items: [
      { id: 'lit-1', shapes: [s('M-512 -209L-546 -195L-546 -152L-512 -169Z M-806 51L-839 72L-839 143L-806 119Z M774 -114L811 -99L811 -30L774 -48Z M452 -193L496 -169L496 -124L452 -152Z', 'honey', 'snip', {}, { glow: 0.45 })] },
      { id: 'lit-2', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.25, to: 0.26 } }], shapes: [s('M-575 -111L-602 -95L-602 -39L-575 -58Z M-873 92L-907 113L-907 191L-873 167Z M699 69L736 97L736 159L699 128Z M-446 -117L-480 -90L-480 -54L-446 -83Z', 'honey', 'snip', {}, { glow: 0.45 })] },
      { id: 'lit-3', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.42, to: 0.43 } }], shapes: [s('M-446 -177L-480 -157L-480 -120L-446 -144Z M-628 28L-655 49L-655 111L-628 87Z M539 -54L583 -22L583 34L539 -3Z M774 6L811 27L811 96L774 71Z M851 181L892 212L892 300L851 265Z', 'cream', 'snip', {}, { glow: 0.45 })] },
    ] },
    // when the tree is lit the snow round it turns
    { id: 'gold-snow', z: 0.02, air: 0, kind: 'drawn', items: [{ id: 'pool', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.5, to: 0.515 } }], shapes: [
      s('M-430 196L-262 104L-40 72L214 90L400 168L470 262L320 366L60 412L-240 388L-420 306Z', 'peach', 'tissue'),
      s('M-330 200L-180 128L20 104L200 132L326 206L296 296L100 346L-130 336L-300 270Z', 'cream', 'snip'),
    ] }] },
    { id: 'tree', z: 0, air: 0, kind: 'drawn', items: [
      { id: 'tree-shadow', moves: [{ do: 'fade', by: -1, on: { of: 'story', from: 0.5, to: 0.515 } }], shapes: [s('M-150 190L-20 170L160 200L420 268L560 340L300 312L60 268L-110 232Z', 'shade', 'tissue')] },
      { id: 'pot', shapes: [s('M-30 130H26L24 212H-28Z', 'plum', 'sheet'), s('M-66 172L62 168L52 232L-54 236Z', 'brick', 'sheet'), s('M-2 170L62 168L52 232L2 234Z', 'plum', 'sheet'), s('M-72 164L-40 154L0 160L40 150L68 162L64 176L-68 180Z', 'snow', 'sheet')] },
      { id: 'fir', pivot: [0, 180], moves: [{ do: 'lean', by: 0.008, on: { of: 'wind' } }], shapes: [
        s('M4 -344C-6 -300 -20 -262 -50 -232L-20 -238C-30 -206 -52 -172 -88 -146L-42 -154C-54 -112 -82 -76 -128 -46L-68 -56C-80 -10 -112 26 -164 52L-92 40C-108 82 -146 118 -212 146C-160 150 -110 160 -70 178C-30 190 40 190 84 172C126 160 170 158 220 158C168 134 132 104 110 66L180 78C134 48 106 14 92 -24L138 -16C104 -46 80 -80 68 -114L106 -108C74 -140 54 -172 46 -202L74 -200C44 -230 24 -276 16 -318Z', 'pine', 'sheet'),
      ], items: [
        { id: 'bough-1', at: [-34, 64], size: 1.2, turn: -4, shapes: bough('pine') },
        { id: 'bough-2', at: [40, 58], size: 1.25, flip: true, turn: -3, shapes: bough('pineLit') },
        { id: 'bough-3', at: [-2, 84], size: 0.8, turn: 1, shapes: bough('pineLit') },
        { id: 'bough-4', at: [44, 96], size: 0.7, flip: true, turn: 1, shapes: bough('pine') },
        { id: 'bough-5', at: [-22, -20], size: 1.0, turn: -3, shapes: bough('pineLit') },
        { id: 'bough-6', at: [34, -26], size: 0.98, flip: true, turn: -4, shapes: bough('pine') },
        { id: 'bough-7', at: [6, 6], size: 0.62, flip: true, turn: -2, shapes: bough('pineLit') },
        { id: 'bough-8', at: [-12, -96], size: 0.78, turn: 0, shapes: bough('pine') },
        { id: 'bough-9', at: [28, -100], size: 0.76, flip: true, turn: 2, shapes: bough('pineLit') },
        { id: 'bough-10', at: [-4, -164], size: 0.56, turn: -4, shapes: bough('pineLit') },
        { id: 'bough-11', at: [20, -172], size: 0.56, flip: true, turn: -3, shapes: bough('pine') },
        { id: 'bough-12', at: [4, -236], size: 0.38, turn: 1, shapes: bough('pine') },
        { id: 'bough-13', at: [12, -244], size: 0.36, flip: true, turn: 1, shapes: bough('pineLit') },
        { id: 'lights', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.5, to: 0.505 } }], items: [
          { id: 'bulbs', many: { n: 34, along: 'M-28 -200C-10 -186 20 -186 44 -206M-60 -108C-20 -84 30 -90 60 -112M-92 -30C-40 0 40 -8 88 -38M-124 44C-50 78 50 70 120 34M-156 112C-60 150 70 142 154 102', size: 0.35, colours: ['honey', 'cream', 'scarlet'], seed: 9 }, moves: [{ do: 'light', by: 0.6, on: { of: 'clock', every: 2.4 } }], shapes: [s('M-6 0L0 -7L6 0L0 7Z', 'honey', 'snip', {}, { glow: 0.7 })] },
          { id: 'star', at: [-2, -330], moves: [{ do: 'size', by: 0.12, on: { of: 'beat' } }], shapes: [s('M0 -34L8 -9L33 -9L13 6L21 31L0 16L-21 31L-13 6L-33 -9L-8 -9Z', 'cream', 'snip', {}, { glow: 1 })] },
        ] },
      ] },
    ] },
    { id: 'tree-light', z: 0, kind: 'light', at: [0, 60], radius: 460, colour: 'honey', strength: 0.17, when: { of: 'story', from: 0.5, to: 0.51 }, moves: [{ do: 'light', by: 0.2, on: { of: 'level' } }] },
    { id: 'square-life', z: -0.03, air: 0, kind: 'drawn', items: [
      { id: 'stall', at: [330, 170], shapes: [
        s('M-70 74L96 90L170 110L20 104Z', 'shade', 'tissue'),
        s('M-66 -10H-58V78H-66Z M74 -8H82V88H74Z', 'plum', 'snip'), s('M-72 30L86 36V86L-70 76Z', 'brick', 'sheet'), s('M-60 34L-44 14L-30 34Z M-24 36L-12 18L4 36Z M12 36L22 12L40 37Z M50 38L60 22L74 38Z', 'honey', 'snip'),
        s('M-90 -8L-60 -66L76 -62L104 0Z', 'scarlet', 'sheet'), s('M-62 -6L-38 -66L-14 -65L-28 -4Z M4 -3L8 -64L34 -63L42 -2Z M72 -1L56 -62L76 -62L104 0Z', 'snow', 'snip'), s('M-66 -62L-50 -76L10 -72L60 -78L82 -60Z', 'lilac', 'sheet'),
      ] },
      { id: 'pair', at: [-214, 262], items: [{ id: 'pair-shadow', shapes: [s('M-6 2L14 0L70 22L96 34L60 28L10 12Z', 'shade', 'tissue')] }, { id: 'tall-one', shapes: coat('brick', 'honey') }, { id: 'short-one', at: [26, 6], size: 0.72, turn: -4, shapes: coat('scarlet', 'snow') }] },
      { id: 'three', at: [150, 296], items: [{ id: 'a', size: 1.08, shapes: coat('cobalt', 'scarlet') }, { id: 'b', at: [30, 10], shapes: coat('plum', 'cream') }, { id: 'c', at: [-30, 14], size: 0.66, moves: [{ do: 'y', by: -7, on: { of: 'beat', ease: 'out' } }], shapes: coat('honey', 'scarlet') }] },
      { id: 'sledger', path: 'M620 430C480 360 360 340 250 380', moves: [{ do: 'along', by: 1, on: { of: 'here' } }], items: [{ id: 'puller', shapes: coat('pine', 'honey') }, { id: 'sled', at: [54, 10], shapes: [s('M-26 -4L20 -8L30 -14L32 -10L22 -2L-26 3Z', 'scarlet', 'snip'), s('M-28 -4L-46 -26L-44 -28L-24 -6Z', 'navy', 'snip'), s('M-10 -6L-4 -28L10 -28L14 -7Z', 'cobalt', 'snip'), s('M-5 -34C-5 -43 9 -43 9 -34C9 -26 -5 -26 -5 -34Z', 'navy', 'snip')] }] },
      { id: 'lamp-l', at: [-330, 330], shapes: [s('M-4 0L-3 -150H3L5 0Z', 'navy', 'snip'), s('M-14 -150L-10 -180H10L14 -150Z', 'honey', 'snip', {}, { glow: 0.8 }), s('M-17 -178L0 -194L17 -178Z', 'navy', 'snip'), s('M-15 -182L0 -200L15 -183L0 -190Z', 'snow', 'snip')] },
      { id: 'lamp-r', at: [470, 60], size: 0.7, shapes: [s('M-4 0L-3 -150H3L5 0Z', 'navy', 'snip'), s('M-14 -150L-10 -180H10L14 -150Z', 'honey', 'snip', {}, { glow: 0.8 }), s('M-17 -178L0 -194L17 -178Z', 'navy', 'snip')] },
    ] },
    { id: 'snowfall', z: -0.2, kind: 'air', go: 'fall', speed: 55, near: -0.5, far: 2.5, n: 260, amount: { of: 'story', from: -0.6, to: 0.8 }, item: { id: 'flake', shapes: [s('M-4 -1L-1 -5L4 -3L5 2L1 5L-4 3Z', 'snow', 'snip')] } },
    // our own roof, under the window
    { id: 'our-roof', z: -0.4, soft: 0.05, air: 0, kind: 'drawn', items: [
      { id: 'eave', shapes: [
        s('M-1900 540L-900 440L-620 452L-420 484L-160 462L60 440L300 452L520 474L820 440L1100 424L1900 500V1200H-1900Z', 'navy', 'sheet'),
        s('M-1900 540L-900 440L-620 452L-420 484L-160 462L60 440L300 452L520 474L820 440L1100 424L1900 500L1100 446L820 466L520 502L300 476L60 466L-160 490L-420 512L-620 478L-900 464Z', 'shade', 'snip'),
      ] },
      { id: 'crow', at: [214, 456], moves: [{ do: 'turn', by: 5, on: { of: 'bar', from: 0.7, to: 1, ease: 'soft' } }], shapes: [s('M-70 -10L-30 -34L-6 -58L6 -76L24 -80L34 -70L56 -64L36 -58L34 -36L18 -12L-6 -2L-34 -4L-78 8Z', 'navy', 'sheet'), s('M-30 -28L-4 -46L10 -30L-2 -12L-34 -8Z', 'cobalt', 'snip'), s('M19 -70h4v4h-4Z', 'honey', 'snip'), s('M-2 -4L-6 10H0L6 -4Z M10 -8L10 8H16L16 -10Z', 'navy', 'snip')] },
    ] },
  ],
  shots: [
    { id: 'whole-square', size: 1, serves: { reveal: 3, release: 3, glow: 2, aftermath: 2 }, from: { hold: [-640, -480, 1280, 960] }, to: { hold: [-600, -470, 1200, 930] }, tall: { from: { hold: [-280, -480, 560, 980] }, to: { hold: [-270, -470, 540, 960] } }, move: 'creep' },
    { id: 'tree', size: 2, serves: { release: 3, glow: 3, lift: 2 }, from: { hold: [-300, -390, 600, 660] }, to: { hold: [-280, -380, 560, 640], into: 0.12 }, move: 'settle' },
    { id: 'crossing', size: 3, serves: { drift: 3, float: 2, rush: 1 }, from: { hold: [90, 80, 500, 330] }, to: { hold: [30, 100, 500, 320] }, tall: { from: { hold: [60, 40, 260, 400] }, to: { hold: [10, 60, 260, 390] } }, move: 'even' },
    { id: 'windows', size: 3, serves: { hush: 3, ache: 2, drift: 2 }, from: { hold: [-900, -330, 560, 520] }, to: { hold: [-860, -340, 540, 500] }, tall: { from: { hold: [-740, -350, 330, 540] }, to: { hold: [-700, -350, 330, 540] } }, move: 'creep' },
    { id: 'clock', size: 4, serves: { held: 3, hush: 2, lift: 1 }, from: { hold: [40, -590, 340, 330] }, to: { hold: [70, -570, 280, 290] }, move: 'creep' },
    { id: 'crow', size: 4, serves: { hush: 2, ache: 2, aftermath: 3 }, from: { hold: [40, 220, 460, 290] }, to: { hold: [70, 230, 420, 270] }, tall: { from: { hold: [100, 120, 240, 390] }, to: { hold: [110, 130, 230, 380] } }, move: 'creep' },
  ],
};

export default { style, set, cast: {} };
