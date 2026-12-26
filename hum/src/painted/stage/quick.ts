/** A stand-in for a picture that isn't painted yet: its shapes in flat colour, small and in a moment. */
import * as THREE from 'three';
import type { Shape, Style } from '../format';
import { boundsOf, type Painted } from '../paint';

export function quickPaint(shapes: Shape[], style: Style, colour: string | undefined, px: number, blank: THREE.Texture): Painted {
  const box = boundsOf(shapes, style);
  const w = Math.max(4, Math.min(1024, Math.ceil(box[2] * px)));
  const h = Math.max(4, Math.min(1024, Math.ceil(box[3] * px)));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.setTransform(w / box[2], 0, 0, h / box[3], (-box[0] * w) / box[2], (-box[1] * h) / box[3]);
  let clipped = false;
  shapes.forEach((s, i) => {
    const path = new Path2D(s.d);
    if (s.inside === 'end' && clipped) {
      g.restore();
      clipped = false;
    }
    if (s.cut) {
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = 1;
      g.fill(path);
      g.globalCompositeOperation = 'source-over';
      return;
    }
    if (s.fill) {
      g.globalAlpha = (s.fill.opacity ?? 1) * (style.paints[s.fill.paint]?.opacity ?? 1);
      g.fillStyle = style.colours[(i === 0 && colour) || s.fill.colour] ?? '#888888';
      g.fill(path);
    }
    if (s.line && style.line.kind !== 'none') {
      g.globalAlpha = 1;
      g.strokeStyle = style.colours[s.line.colour] ?? '#222222';
      g.lineWidth = style.line.width * (s.line.weight ?? 1);
      g.lineJoin = g.lineCap = 'round';
      g.stroke(path);
    }
    if (s.inside === 'start') {
      if (clipped) g.restore();
      g.save();
      g.clip(path);
      clipped = true;
    }
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.premultiplyAlpha = true;
  tex.generateMipmaps = false;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  return { colour: tex, info: blank, box, bytes: w * h * 4, dispose: () => tex.dispose() };
}
