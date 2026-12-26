// The film. Each shot is built from nothing by its own function, and is on from `from` to `to` (seconds of the song).
// What there is to build with: hum-world (references/world.md of the skill). This one shot only shows how it goes.
import { V, col, stuff, box, ball, row, cut, shine, lamp, begin, C, cam, DURATION, LINES } from 'hum-world';

const first = Object.keys(LINES)[0];
const table = stuff({ color: '#7d97a3', roughness: 0.9 }, { scale: 8, bump: 0.3, vary: 0.2 });
const clay = stuff({ color: '#e8b04b', roughness: 0.7 }, { scale: 18, bump: 0.3, vary: 0.12 });

const example = () => {
  begin(3);
  C.scene.background = col('#a9c0c9');
  box(30, 0.2, 24, table, [0, -0.1, 0], C.scene, 0.05);
  ball(0.45, clay, [1.9, 0.45, -1], C.scene);
  if (first) {
    const W = cut(row(first, 0, 2), { em: 0.3, x: 0, z: 0.4, layers: () => [[0.16, clay]] });
    // each letter drops onto the table as its word is sung
    C.moves.push((t) => W.l.forEach((l) => { const q = t - l.at + 0.05; l.g.visible = q > 0; l.g.position.y = Math.max(0, 0.9 - 5 * q * q * 2); }));
  }
  C.bulbs.push({ p: V(-2, 2.4, 2), c: '#ffd9a0', k: 14 });
  return { ...C, light: { span: 6, moonC: '#fff3e0', moonK: 5, domeC: '#c9dcf2', domeK: 3 }, cam: cam([[0, [0, 2.2, 7], [0, 0.6, 0], 32], [DURATION, [0.6, 1.8, 6], [0, 0.6, 0], 32]]) };
};
export const SHOTS = [{ name: 'example', from: 0, to: DURATION, make: example }];
