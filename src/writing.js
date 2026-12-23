// Turns words into places for snowflakes to be.

const FACE = 'italic 600 100px "Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif';
const MAX_LINE = 15, MAX_LINES = 3;

/** Wrap a message and split it into pages the globe can hold. */
export function paginate(text) {
  const lines = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= MAX_LINE) lines[lines.length - 1] += ' ' + word;
    else lines.push(word);
  }
  // spread the lines so that no page is left with a single orphan
  const pages = [], n = Math.ceil(lines.length / MAX_LINES);
  for (let i = 0; i < n; i++) pages.push(lines.slice(Math.round((i * lines.length) / n), Math.round(((i + 1) * lines.length) / n)));
  return pages;
}

/** x, y, z triples in the viewer's frame: x to the right, y up, z towards the eye. */
export function flakesFor(lines, budget, pitch = 0.3) {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  x.font = FACE;
  const LH = 112, w = Math.ceil(Math.max(...lines.map((l) => x.measureText(l).width))) + 40, h = LH * lines.length + 40;
  c.width = w; c.height = h;
  x.font = FACE; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
  lines.forEach((l, i) => x.fillText(l, w / 2, 20 + LH * (i + 0.5)));
  const px = x.getImageData(0, 0, w, h).data;
  let area = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 120) area++;
  const unit = Math.min(1.16 / w, 0.6 / h, 0.0023); // globe units per canvas pixel
  const want = Math.min(budget, area * unit * unit * 36000 + 300), step = Math.max(1, Math.sqrt(area / want)), out = [];
  for (let j = 0, row = 0; j < h; j += step * 0.866, row++)
    for (let i = (row & 1) * step * 0.5; i < w; i += step) {
      if (px[(Math.floor(j) * w + Math.floor(i)) * 4 + 3] <= 120) continue;
      const X = (i - w / 2) * unit, Y = (h / 2 - j) * unit, Z = -X * X * 0.35;
      out.push(X, 0.3 + Y * Math.cos(pitch) + Z * Math.sin(pitch), 0.2 - Y * Math.sin(pitch) + Z * Math.cos(pitch));
    }
  return new Float32Array(out);
}
