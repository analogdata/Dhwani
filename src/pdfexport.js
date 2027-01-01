// Writes the reader's annotations into a copy of the PDF (pdf-lib, MIT). Loaded only when you save.
import { arrowParts } from './arrow.js';
import { PDFDocument, StandardFonts, rgb, LineCapStyle, BlendMode } from 'pdf-lib';

const hex = (h) => {
  const n = parseInt(String(h).replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

// ann: { [pageNumber]: annotation[] } in page units (scale-1 viewport, origin top-left)
// sizes: { [pageNumber]: { W, H } } the page size in those units
export async function exportAnnotated(bytes, ann, sizes) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  let skipped = 0;

  for (const [num, list] of Object.entries(ann)) {
    const page = pages[num - 1];
    if (!page || !list.length) continue;
    if (page.getRotation().angle % 360 !== 0) { skipped += list.length; continue; } // rotated pages are not supported
    const cb = page.getCropBox();
    const { W } = sizes[num];
    const s = cb.width / W;
    const X = (x) => cb.x + x * s;
    const Y = (y) => cb.y + cb.height - y * s;

    for (const a of list) {
      const color = hex(a.color);
      if (a.type === 'hl') {
        for (const [x, y, w, h] of a.rects) page.drawRectangle({ x: X(x), y: Y(y + h), width: w * s, height: h * s, color, opacity: 0.45, blendMode: BlendMode.Multiply });
      } else if (a.type === 'ul' || a.type === 'st') {
        for (const [x, y, w, h] of a.rects) {
          const yy = a.type === 'ul' ? y + h * 0.95 : y + h * 0.55;
          page.drawLine({ start: { x: X(x), y: Y(yy) }, end: { x: X(x + w), y: Y(yy) }, thickness: Math.max(1, h * 0.07) * s, color });
        }
      } else if (a.type === 'pen' || a.type === 'marker') {
        const d = a.pts.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ');
        page.drawSvgPath(d, {
          x: cb.x, y: cb.y + cb.height, scale: s,
          borderColor: color, borderWidth: a.width, borderLineCap: LineCapStyle.Round,
          borderOpacity: a.type === 'marker' ? 0.4 : 1,
        });
      } else if (a.type === 'arrow') {
        const { line, head } = arrowParts(a.pts, a.width);
        const d = (ps) => ps.map(([px, py], i) => (i ? 'L' : 'M') + px + ' ' + py).join(' ');
        const o = { x: cb.x, y: cb.y + cb.height, scale: s };
        page.drawSvgPath(d(line), { ...o, borderColor: color, borderWidth: a.width, borderLineCap: LineCapStyle.Round });
        page.drawSvgPath(d(head) + ' Z', { ...o, color, borderColor: color, borderWidth: 1 });
      } else if (a.type === 'rect') {
        page.drawRectangle({ x: X(a.x), y: Y(a.y + a.h), width: a.w * s, height: a.h * s, borderColor: color, borderWidth: a.width * s });
      } else if (a.type === 'ellipse') {
        page.drawEllipse({ x: X(a.x + a.w / 2), y: Y(a.y + a.h / 2), xScale: (a.w * s) / 2, yScale: (a.h * s) / 2, borderColor: color, borderWidth: a.width * s });
      } else if (a.type === 'text') {
        const size = (a.size || 14) * s;
        a.text.split('\n').forEach((line, i) => {
          const safe = line.replace(/[^\x20-\x7E -ÿ]/g, '?'); // the built-in font covers Latin text only
          if (safe.trim()) page.drawText(safe, { x: X(a.x), y: Y(a.y) - size * (1 + i * 1.2) + size * 0.15, size, font, color });
        });
      }
    }
  }
  return { bytes: await doc.save(), skipped };
}
