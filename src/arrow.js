// Shared by the reader and the PDF exporter: turns a drawn path into a line plus an arrowhead triangle.
// pts: [[x,y],...] (2 points = straight arrow, many = freehand). Returns { line, head } in the same units.
export function arrowParts(pts, width) {
  const tip = pts[pts.length - 1];
  const L = Math.max(10, width * 4.5);
  // direction: from a point a little way back along the path, so a wobbly end does not flip the head
  let back = pts[0];
  for (let i = pts.length - 2; i >= 0; i--) {
    back = pts[i];
    if (Math.hypot(tip[0] - back[0], tip[1] - back[1]) >= L * 0.7) break;
  }
  let dx = tip[0] - back[0], dy = tip[1] - back[1];
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const px = -dy, py = dx, hw = L * 0.42;
  const bx = tip[0] - dx * L, by = tip[1] - dy * L;
  const head = [tip, [bx + px * hw, by + py * hw], [bx - px * hw, by - py * hw]];
  // the line stops inside the head so its end never pokes past the tip
  const stop = L * 0.8;
  const line = pts.filter((p) => Math.hypot(tip[0] - p[0], tip[1] - p[1]) > stop);
  line.push([tip[0] - dx * stop, tip[1] - dy * stop]);
  return { line, head };
}
