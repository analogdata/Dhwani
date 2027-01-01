// A small PDF viewer with a real text layer, so PDF text can be selected and read aloud.
// Chrome's built-in PDF viewer hides its text from extensions; pdf.js (Apache-2.0) does not.
const $ = (id) => document.getElementById(id);
const cmd = (c, extra) => chrome.runtime.sendMessage({ type: 'cmd', cmd: c, ...extra });
const BASE = 4 / 3; // 100% zoom = 96 dpi, like Chrome's viewer
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const MAXPX = 16e6; // cap canvas size so high zoom does not eat memory
let zoom = 1, scale = BASE;

import { arrowParts } from './arrow.js';

// ----- icons (Material-style, 24x24; "f:" = filled, "s:" = stroked) -----
const IC = {
  menu: 'f:M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  plus: 'f:M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  minus: 'f:M19 13H5v-2h14v2z',
  fit: 's:M4 5v14M20 5v14M8 12h8M8 12l2.5-2.5M8 12l2.5 2.5M16 12l-2.5-2.5M16 12l-2.5 2.5',
  cursor: 'f:M5 3l14 8-6 2 3.5 7-2.5 1.2L9.5 14 5 18z',
  highlight: 'f:M6 14l3 3v5h6v-5l3-3V9H6v5zm5-12h2v3h-2V2zM3.5 5.88l1.41-1.41 2.12 2.12L5.62 8 3.5 5.88zm13.46.71l2.12-2.12 1.41 1.41L18.38 8l-1.42-1.41z',
  underline: 's:M7 4v7a5 5 0 0 0 10 0V4M5 20h14',
  strike: 's:M5 12h14M16.5 7.5C16 5.5 14 4.5 12 4.5c-2.5 0-4.2 1.3-4.2 3.2 0 1.6 1.3 2.5 4.2 3.3M8 16.5c.6 2 2.3 3 4.5 3 2.5 0 4.2-1.3 4.2-3.2 0-.9-.4-1.5-1.1-2',
  pen: 'f:M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  marker: 's:M4 20l1-4 10.5-10.5 3 3L8 19zM13.5 7.5l3 3M3 21h6',
  text: 's:M4 7V5h11v2M9.5 5v14M13 11h7v1.5M16.5 11.5V19',
  eraser: 's:M4 16l9-9a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L12 20H7zM9 11l6 6M11 20h9',
  rect: 's:M4 6h16v12H4z',
  square: 's:M6 6h12v12H6z',
  ellipse: 's:M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z',
  circle: 's:M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  trash: 'f:M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  arrow: 's:M5 19L19 5M10 5h9v9',
  farrow: 's:M4 18c2-7 5-1 8-6s3-5 6-6M13 6h5v5',
  undo: 'f:M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z',
  redo: 'f:M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z',
  play: 'f:M8 5v14l11-7z',
  pause: 'f:M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  stop: 'f:M6 6h12v12H6z',
  next: 'f:M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  prev: 'f:M6 6h2v12H6zm3.5 6l8.5 6V6z',
};
const icon = (n) => {
  const d = IC[n].slice(2);
  return IC[n][0] === 'f'
    ? `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="${d}"/></svg>`
    : `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
};
document.querySelectorAll('[data-ic]').forEach((b) => (b.innerHTML = icon(b.dataset.ic)));

const pdfjs = await import(chrome.runtime.getURL('pdfjs/pdf.min.mjs'));
pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdfjs/pdf.worker.min.mjs');

let pdf = null, pages = [], textReady = Promise.resolve(), gen = 0, noteText = 'Ready', noteErr = false, state = { status: 'idle' }, io = null, zt = 0;
const isPlaying = () => state.status === 'speaking' || state.status === 'paused';
const headH = () => $('top').offsetHeight;

function paint() {
  const playing = isPlaying(), paused = state.status === 'paused';
  $('pause').innerHTML = icon(playing && !paused ? 'pause' : 'play');
  $('pause').title = playing ? (paused ? 'Resume' : 'Pause') : 'Read selection, or from this page';
  $('pause').disabled = state.status === 'loading';
  $('stop').disabled = !(playing || state.status === 'loading');
  $('prev').disabled = $('next').disabled = !playing;
  let t = noteText, err = noteErr;
  if (state.status === 'loading') t = state.progress != null && state.progress < 1 ? `Downloading voice model… ${Math.round(state.progress * 100)}%` : 'Starting voice…';
  else if (playing) t = (paused ? 'Paused' : 'Reading') + (state.current && state.total ? ` sentence ${state.current.i + 1} of ${state.total}` : '');
  else if (state.status === 'error') { t = state.error || 'Something went wrong'; err = true; }
  $('status').textContent = t;
  $('status').title = t;
  $('status').classList.toggle('err', err);
}
const note = (t, err = false) => { noteText = t; noteErr = err; paint(); };

// ----- drawing pages -----
function sizeDiv(p) {
  p.div.style.width = p.W * scale + 'px';
  p.div.style.height = p.H * scale + 'px';
  p.div.style.setProperty('--scale-factor', scale);
}

async function getPage(p) {
  p.page ??= await pdf.getPage(p.n);
  if (!p.sized) {
    const v = p.page.getViewport({ scale: 1 });
    if (Math.abs(v.width - p.W) > 0.5 || Math.abs(v.height - p.H) > 0.5) { setUnits(p, v.width, v.height); sizeDiv(p); }
    p.sized = true;
  }
  return p.page;
}

async function renderCanvas(p) {
  if (p.rendered) return;
  p.rendered = true;
  const my = ++p.rid;
  try { p.task?.cancel(); } catch {}
  const page = await getPage(p);
  const vp = page.getViewport({ scale });
  const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAXPX / (vp.width * vp.height)));
  const c = document.createElement('canvas'); // drawn off-screen, then swapped in, so zooming does not flash blank
  c.width = Math.max(1, Math.floor(vp.width * dpr)); c.height = Math.max(1, Math.floor(vp.height * dpr));
  p.task = page.render({ canvas: c, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
  try { await p.task.promise; } catch { return; }
  if (my !== p.rid || !p.rendered) return;
  p.canvas.replaceWith(c);
  p.canvas = c;
}

function freeCanvas(p) {
  if (!p.rendered) return;
  p.rendered = false; p.rid++;
  try { p.task?.cancel(); } catch {}
  p.canvas.width = p.canvas.height = 0;
}

async function ensureText(p) {
  if (p.textDone) return;
  p.textDone = true;
  const box = p.text;
  const page = await getPage(p);
  const vp = page.getViewport({ scale });
  const layer = new pdfjs.TextLayer({ textContentSource: await page.getTextContent(), container: box, viewport: vp });
  p.tl = layer;
  try { await layer.render(); } catch {}
}

// Text layers for every page are built in the background, so "read whole PDF" can start quickly.
async function prepareText(my) {
  for (const p of pages) {
    if (my !== gen) return;
    await ensureText(p);
    if (p.n % 5 === 0) await new Promise((r) => setTimeout(r));
  }
  if (my === gen) {
    const total = pages.reduce((n, p) => n + p.text.textContent.length, 0);
    if (total < 30) note('No selectable text found. This looks like a scanned PDF (pictures of text), which would need OCR.', true);
  }
}

const nearViewport = (p) => { const r = p.div.getBoundingClientRect(); return r.bottom > -800 && r.top < innerHeight + 800; };
function renderVisible() {
  for (const p of pages) if (nearViewport(p)) { renderCanvas(p); ensureText(p); }
}

// ----- zoom -----
const currentPage = () => {
  const y = headH() + (innerHeight - headH()) * 0.35;
  return pages.find((p) => p.div.getBoundingClientRect().bottom >= y) || pages[pages.length - 1] || null;
};

function setZoom(z) {
  if (!pages.length) return;
  z = Math.min(4, Math.max(0.25, Math.round(z * 100) / 100));
  if (z === zoom) return;
  const cp = currentPage();
  const r = cp.div.getBoundingClientRect();
  const frac = (headH() - r.top) / r.height; // where in the page the top of the view sits
  zoom = z; scale = z * BASE;
  $('zoomLbl').textContent = Math.round(z * 100) + '%';
  for (const p of pages) { sizeDiv(p); p.rendered = false; p.rid++; try { p.task?.cancel(); } catch {} }
  const r2 = cp.div.getBoundingClientRect();
  scrollBy(0, r2.top - headH() + frac * r2.height);
  clearTimeout(zt);
  zt = setTimeout(rebuild, 120); // wait for the zoom to settle before the heavy work
}

function rebuild() {
  const my = ++gen;
  for (const p of pages) {
    try { p.tl?.cancel(); } catch {}
    const nt = document.createElement('div');
    nt.className = 'textLayer';
    p.text.replaceWith(nt);
    p.text = nt; p.textDone = false;
  }
  renderVisible();
  textReady = prepareText(my);
}

function stepZoom(dir) {
  const next = dir > 0 ? ZOOMS.find((z) => z > zoom + 0.001) : [...ZOOMS].reverse().find((z) => z < zoom - 0.001);
  if (next) setZoom(next);
}
function fitWidth() {
  if (pages.length) setZoom((innerWidth - 48) / (pages[0].W * BASE));
}

async function openDoc(source, name) {
  const my = ++gen;
  $('empty').hidden = true;
  $('pages').replaceChildren();
  io?.disconnect();
  pages = [];
  note('Opening…');
  let doc;
  try { doc = await pdfjs.getDocument({ ...source, isEvalSupported: false, verbosity: 0 }).promise; }
  catch (e) {
    $('empty').hidden = false;
    const m = String(e?.message || e);
    note(/password/i.test(m) ? 'This PDF is password protected.'
      : /Failed to fetch|NetworkError|CORS|Unexpected server response|Missing PDF/i.test(m) ? "Couldn't open that address (the site may block it, or a local file needs 'Allow access to file URLs' for this extension). Use Open PDF… to pick the file instead."
      : 'Could not open the PDF: ' + m, true);
    return;
  }
  if (my !== gen) return;
  pdf = doc; hist = []; redo = []; ann = {}; fp = null; syncUndo();
  $('title').textContent = name || 'PDF';
  document.title = (name || 'PDF') + ' · Rajath Reader';
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const p = pages[en.target.dataset.n - 1];
      if (!p) continue;
      if (en.isIntersecting) { renderCanvas(p); ensureText(p); } else freeCanvas(p);
    }
  }, { rootMargin: '800px 0px' });
  const first = await doc.getPage(1);
  const v1 = first.getViewport({ scale: 1 });
  zoom = Math.round(Math.min(1.5, Math.max(0.5, (innerWidth - 48) / (v1.width * BASE))) * 100) / 100;
  scale = zoom * BASE;
  $('zoomLbl').textContent = Math.round(zoom * 100) + '%';
  $('pageTotal').textContent = doc.numPages;
  $('pageNum').value = 1;
  for (let n = 1; n <= doc.numPages; n++) {
    const div = document.createElement('div');
    div.className = 'page';
    div.dataset.n = n;
    const canvas = document.createElement('canvas');
    const text = document.createElement('div');
    text.className = 'textLayer';
    const back = el('svg', { class: 'ann annBack' });
    const front = el('svg', { class: 'ann annFront' });
    const notes = document.createElement('div');
    notes.className = 'notes';
    div.append(canvas, back, text, front, notes);
    $('pages').append(div);
    const p = { n, div, canvas, text, back, front, notes, page: n === 1 ? first : null, W: v1.width, H: v1.height, rid: 0 };
    setUnits(p, v1.width, v1.height);
    sizeDiv(p);
    pages.push(p);
    wirePage(p);
    io.observe(div);
  }
  fp = doc.fingerprints?.[0] || null;
  loadAnn();
  pages.forEach(drawAnn);
  textReady = prepareText(my);
  note(`${doc.numPages} page${doc.numPages > 1 ? 's' : ''}. Select text to read it, or press play.`);
}

// ----- annotations -----
// Annotations are stored in "page units" (the page at scale 1, origin top-left), so they stay put at any zoom.
const NS = 'http://www.w3.org/2000/svg';
const SWATCHES = ['#facc15', '#4ade80', '#f472b6', '#60a5fa', '#fb923c', '#ef4444', '#111827'];
let textSize = 16, editing = null, tool = 'select', color = SWATCHES[0], width = 3, ann = {}, hist = [], redo = [], fp = null;

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.append(e);
  return e;
}
const uid = () => Math.random().toString(36).slice(2, 10);
function setUnits(p, W, H) {
  p.W = W; p.H = H;
  for (const svg of [p.back, p.front]) svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
}
const pt = (e, p) => {
  const b = p.div.getBoundingClientRect();
  return [+(((e.clientX - b.left) / b.width) * p.W).toFixed(2), +(((e.clientY - b.top) / b.height) * p.H).toFixed(2)];
};
const pathD = (pts) => pts.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ');
const penWidth = (t, w) => (t === 'marker' ? w * 4 : w);

function saveAnn() { if (fp) try { localStorage.setItem('rrann:' + fp, JSON.stringify(ann)); } catch {} }
function loadAnn() { try { ann = JSON.parse(localStorage.getItem('rrann:' + fp) || '{}'); } catch { ann = {}; } }
function syncUndo() { $('undo').disabled = !hist.length; $('redo').disabled = !redo.length; }

function arrowEl(a, parent) {
  const { line, head } = arrowParts(a.pts, a.width);
  el('path', { d: pathD(line), fill: 'none', stroke: a.color, 'stroke-width': a.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
  el('path', { d: pathD(head) + ' Z', fill: a.color, stroke: a.color, 'stroke-width': 1, 'stroke-linejoin': 'round' }, parent);
}

function shapeEl(a, parent, id) {
  const common = { fill: 'none', stroke: a.color, 'stroke-width': a.width, 'stroke-linejoin': 'round' };
  if (id) common['data-id'] = id;
  return a.type === 'rect'
    ? el('rect', { ...common, x: a.x, y: a.y, width: a.w, height: a.h }, parent)
    : el('ellipse', { ...common, cx: a.x + a.w / 2, cy: a.y + a.h / 2, rx: a.w / 2, ry: a.h / 2 }, parent);
}

const noteFont = (s) => `calc(var(--scale-factor) * ${s}px)`;

function drawAnn(p) {
  p.back.replaceChildren(); p.front.replaceChildren(); p.notes.replaceChildren();
  for (const a of ann[p.n] || []) {
    if (a.type === 'hl' || a.type === 'ul' || a.type === 'st') {
      for (const [x, y, w, h] of a.rects) {
        if (a.type === 'hl') el('rect', { x, y, width: w, height: h, rx: 1.5, fill: a.color, 'fill-opacity': 0.55, 'data-id': a.id }, p.back);
        else {
          const yy = a.type === 'ul' ? y + h * 0.95 : y + h * 0.55;
          el('line', { x1: x, x2: x + w, y1: yy, y2: yy, stroke: a.color, 'stroke-width': Math.max(1, h * 0.07), 'data-id': a.id }, p.back);
        }
      }
    } else if (a.type === 'pen' || a.type === 'marker') {
      el('path', { d: pathD(a.pts), fill: 'none', stroke: a.color, 'stroke-width': a.width, 'stroke-opacity': a.type === 'marker' ? 0.4 : 1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-id': a.id }, p.front);
    } else if (a.type === 'arrow') {
      const g = el('g', { 'data-id': a.id }, p.front);
      arrowEl(a, g);
      el('path', { d: pathD(a.pts), fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(a.width, 10), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g); // wider invisible target for the eraser
    } else if (a.type === 'rect' || a.type === 'ellipse') {
      shapeEl(a, p.front, a.id);
      const hit = shapeEl({ ...a, width: Math.max(a.width, 10) }, p.front, a.id); // invisible, wider target so the eraser is easy to hit
      hit.setAttribute('stroke', 'transparent');
    } else if (a.type === 'text') {
      const n = document.createElement('div');
      n.className = 'note';
      n.dataset.id = a.id;
      n.style.left = (a.x / p.W) * 100 + '%';
      n.style.top = (a.y / p.H) * 100 + '%';
      n.style.color = a.color;
      n.style.fontSize = noteFont(a.size || 14);
      n.textContent = a.text;
      p.notes.append(n);
    }
  }
}

function addAnn(p, a, record = true) {
  a.id ||= uid();
  (ann[p.n] ||= []).push(a);
  if (record) { hist.push({ op: 'add', p, a }); redo = []; }
  drawAnn(p); saveAnn(); syncUndo();
}
function removeAnn(p, id, record = true) {
  const list = ann[p.n] || [];
  const i = list.findIndex((a) => a.id === id);
  if (i < 0) return;
  const [a] = list.splice(i, 1);
  if (record) { hist.push({ op: 'del', p, a }); redo = []; }
  drawAnn(p); saveAnn(); syncUndo();
}
function undo() {
  const h = hist.pop();
  if (!h) return;
  if (h.op === 'clear') { ann = h.snap; pages.forEach(drawAnn); saveAnn(); }
  else h.op === 'add' ? removeAnn(h.p, h.a.id, false) : addAnn(h.p, h.a, false);
  redo.push(h); syncUndo();
}
function redoIt() {
  const h = redo.pop();
  if (!h) return;
  if (h.op === 'clear') { ann = {}; pages.forEach(drawAnn); saveAnn(); }
  else h.op === 'add' ? addAnn(h.p, h.a, false) : removeAnn(h.p, h.a.id, false);
  hist.push(h); syncUndo();
}
function clearAll() {
  const n = Object.values(ann).reduce((s, l) => s + l.length, 0);
  if (!n) return note('There are no annotations to clear.');
  if (!confirm(`Delete all ${n} annotation${n > 1 ? 's' : ''} in this PDF? You can undo this with the Undo button.`)) return;
  hist.push({ op: 'clear', snap: ann });
  redo = [];
  ann = {};
  pages.forEach(drawAnn); saveAnn(); syncUndo();
  note('Cleared all annotations.');
}

// Cursor icons: the pointer becomes the tool, in the chosen colour.
const cur = (svg, x, y) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 24 24'>${svg}</svg>`)}") ${x} ${y}, auto`;
const CURSORS = {
  hl: (c) => cur(`<path d='M4 21l1.5-4.5L15 7l4 4-9.5 9.5z' fill='${c}' stroke='#111' stroke-width='1.2' stroke-linejoin='round'/><path d='M14 8l4 4' stroke='#111' stroke-width='1.2'/>`, 5, 24),
  ul: (c) => cur(`<path d='M8 4h8M12 4v12M8 16h8' stroke='#111' stroke-width='1.8' fill='none'/><path d='M6 20h12' stroke='${c}' stroke-width='3'/>`, 14, 14),
  st: (c) => cur(`<path d='M8 4h8M12 4v16M8 20h8' stroke='#111' stroke-width='1.8' fill='none'/><path d='M6 12h12' stroke='${c}' stroke-width='3'/>`, 14, 14),
  pen: (c) => cur(`<path d='M3 21l1.2-5L16 4.2 19.8 8 8 19.8z' fill='${c}' stroke='#111' stroke-width='1.2' stroke-linejoin='round'/>`, 4, 24),
  marker: (c) => cur(`<path d='M5 19l2-5 9-9 4 4-9 9z' fill='${c}' fill-opacity='.85' stroke='#111' stroke-width='1.2' stroke-linejoin='round'/><circle cx='4.5' cy='19.5' r='2.4' fill='${c}' stroke='#111' stroke-width='1'/>`, 5, 24),
  eraser: () => cur(`<path d='M4 15l9-9 6 6-6 6H8z' fill='#fff' stroke='#111' stroke-width='1.4' stroke-linejoin='round'/><path d='M8.5 10.5l6 6' stroke='#111' stroke-width='1.2'/>`, 7, 24),
};
function updateCursor() {
  const f = CURSORS[tool];
  if (f) document.body.style.setProperty('--cur', f(color));
  else document.body.style.removeProperty('--cur');
}

const SHAPES = ['rect', 'square', 'ellipse', 'circle'];
const WIDTH_TOOLS = ['pen', 'marker', 'arrow', 'farrow', ...SHAPES];
function setTool(t) {
  tool = t;
  document.body.className = 'tool-' + t;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  $('opts').hidden = t === 'select' || t === 'eraser';
  $('sizeBox').hidden = !WIDTH_TOOLS.includes(t);
  $('textBox').hidden = t !== 'text';
  updateCursor();
}

// Freehand drawing and text notes are wired per page.
function wirePage(p) {
  p.front.addEventListener('pointerdown', (e) => {
    const t = tool;
    if (t !== 'arrow' && t !== 'farrow') return;
    e.preventDefault();
    p.front.setPointerCapture(e.pointerId);
    const c = color, w = width, start = pt(e, p);
    let pts = [start, start], live = null;
    const draw = () => {
      live?.remove();
      live = el('g', {}, p.front);
      if (Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) > 1) arrowEl({ pts, color: c, width: w }, live);
    };
    const move = (ev) => {
      const q = pt(ev, p);
      if (t === 'arrow') {
        let [x, y] = q;
        if (ev.shiftKey) { // snap to 45 degree steps
          const dx = x - start[0], dy = y - start[1], r = Math.hypot(dx, dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          x = start[0] + r * Math.cos(a); y = start[1] + r * Math.sin(a);
        }
        pts = [start, [+x.toFixed(2), +y.toFixed(2)]];
      } else {
        const l = pts[pts.length - 1];
        if (Math.hypot(q[0] - l[0], q[1] - l[1]) < 0.8) return;
        if (pts.length === 2 && pts[0] === pts[1]) pts = [start];
        pts.push(q);
      }
      draw();
    };
    const end = () => {
      p.front.removeEventListener('pointermove', move);
      p.front.removeEventListener('pointerup', end);
      p.front.removeEventListener('pointercancel', end);
      live?.remove();
      const a = pts[0], b = pts[pts.length - 1];
      if (pts.length < 2 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 6) return; // a tap is not an arrow
      addAnn(p, { type: 'arrow', color: c, width: w, pts });
    };
    p.front.addEventListener('pointermove', move);
    p.front.addEventListener('pointerup', end);
    p.front.addEventListener('pointercancel', end);
  });

  p.front.addEventListener('pointerdown', (e) => {
    const t = tool;
    if (!SHAPES.includes(t)) return;
    e.preventDefault();
    p.front.setPointerCapture(e.pointerId);
    const c = color, w = width, [x0, y0] = pt(e, p);
    const kind = t === 'rect' || t === 'square' ? 'rect' : 'ellipse';
    const geom = (ev) => {
      const [x, y] = pt(ev, p);
      let dx = x - x0, dy = y - y0;
      if (t === 'square' || t === 'circle' || ev.shiftKey) {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        dx = (dx < 0 ? -1 : 1) * m; dy = (dy < 0 ? -1 : 1) * m;
      }
      return { x: Math.min(x0, x0 + dx), y: Math.min(y0, y0 + dy), w: Math.abs(dx), h: Math.abs(dy) };
    };
    let g = { x: x0, y: y0, w: 0, h: 0 }, live = null;
    const draw = () => { live?.remove(); live = shapeEl({ type: kind, color: c, width: w, ...g }, p.front); };
    const move = (ev) => { g = geom(ev); draw(); };
    const end = (ev) => {
      p.front.removeEventListener('pointermove', move);
      p.front.removeEventListener('pointerup', end);
      p.front.removeEventListener('pointercancel', end);
      live?.remove();
      if (ev.type === 'pointerup') g = geom(ev);
      if (g.w < 3 && g.h < 3) return;
      addAnn(p, { type: kind, color: c, width: w, x: +g.x.toFixed(2), y: +g.y.toFixed(2), w: +g.w.toFixed(2), h: +g.h.toFixed(2) });
    };
    p.front.addEventListener('pointermove', move);
    p.front.addEventListener('pointerup', end);
    p.front.addEventListener('pointercancel', end);
  });

  p.front.addEventListener('pointerdown', (e) => {
    if (tool !== 'pen' && tool !== 'marker') return;
    e.preventDefault();
    p.front.setPointerCapture(e.pointerId);
    const t = tool, w = penWidth(t, width), c = color;
    let pts = [pt(e, p)];
    const live = el('path', { fill: 'none', stroke: c, 'stroke-width': w, 'stroke-opacity': t === 'marker' ? 0.4 : 1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: pathD(pts) }, p.front);
    const move = (ev) => {
      const q = pt(ev, p), l = pts[pts.length - 1];
      if (Math.hypot(q[0] - l[0], q[1] - l[1]) < 0.6) return;
      pts.push(q);
      live.setAttribute('d', pathD(pts));
    };
    const up = () => {
      p.front.removeEventListener('pointermove', move);
      p.front.removeEventListener('pointerup', up);
      live.remove();
      if (pts.length === 1) pts.push([pts[0][0] + 0.1, pts[0][1]]); // a tap makes a dot
      addAnn(p, { type: t, color: c, width: w, pts });
    };
    p.front.addEventListener('pointermove', move);
    p.front.addEventListener('pointerup', up);
  });

  p.notes.addEventListener('click', (e) => {
    if (tool !== 'text') return;
    const note = e.target.closest('.note');
    if (note) return editNote(p, note);
    if (e.target !== p.notes) return;
    if (editing) return; // the click that ends one note should not start another
    const [x, y] = pt(e, p);
    const n = document.createElement('div');
    n.className = 'note';
    n.style.left = (x / p.W) * 100 + '%';
    n.style.top = (y / p.H) * 100 + '%';
    n.style.color = color;
    n.style.fontSize = noteFont(textSize);
    p.notes.append(n);
    beginEdit(p, n, (text, size) => { n.remove(); if (text) addAnn(p, { type: 'text', x, y, text, color, size }); });
  });
}

// Edit a note in place. The size slider changes the size of the note being edited.
function beginEdit(p, n, done) {
  n.contentEditable = 'true';
  n.focus();
  const st = { n, size: textSize };
  editing = st;
  const onBlur = (ev) => {
    if (ev.relatedTarget?.id === 'textSize') return; // moving to the size slider: keep editing
    n.removeEventListener('blur', onBlur);
    editing = null;
    done(n.innerText.trim(), st.size);
  };
  st.finish = () => onBlur({ relatedTarget: null });
  n.addEventListener('blur', onBlur);
}

function editNote(p, n) {
  const a = (ann[p.n] || []).find((x) => x.id === n.dataset.id);
  if (!a || editing) return;
  textSize = a.size || 14;
  $('textSize').value = textSize; $('textSizeVal').textContent = textSize;
  beginEdit(p, n, (text, size) => {
    if (text) { a.text = text; a.size = size; drawAnn(p); saveAnn(); } else removeAnn(p, a.id);
  });
}

// Eraser: click any annotation.
$('pages').addEventListener('click', (e) => {
  if (tool !== 'eraser') return;
  const t = e.target.closest?.('[data-id]');
  const p = t && pages.find((q) => q.div.contains(t));
  if (p) removeAnn(p, t.dataset.id);
});

// Text markup: select text with Highlight / Underline / Strike active and it is applied on release.
function applyMarkup() {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  if (!$('pages').contains(range.commonAncestorContainer)) return;
  const byPage = new Map();
  for (const r of range.getClientRects()) {
    if (r.width < 1 || r.height < 1) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const p = pages.find((q) => { const b = q.div.getBoundingClientRect(); return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom; });
    if (!p) continue;
    const b = p.div.getBoundingClientRect();
    if (r.height > b.height * 0.2) continue; // skip big container boxes
    const k = p.W / b.width;
    (byPage.get(p) || byPage.set(p, []).get(p)).push([(r.left - b.left) * k, (r.top - b.top) * k, r.width * k, r.height * k]);
  }
  for (const [p, rects] of byPage) {
    rects.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const merged = [];
    for (const r of rects) {
      const l = merged[merged.length - 1];
      if (l && Math.abs(l[1] - r[1]) < r[3] * 0.4 && r[0] <= l[0] + l[2] + 3) {
        const x2 = Math.max(l[0] + l[2], r[0] + r[2]), y1 = Math.min(l[1], r[1]), y2 = Math.max(l[1] + l[3], r[1] + r[3]);
        l[2] = x2 - l[0]; l[1] = y1; l[3] = y2 - y1;
      } else merged.push(r.map((v) => +v.toFixed(2)));
    }
    addAnn(p, { type: tool, color, rects: merged.map((r) => r.map((v) => +v.toFixed(2))) });
  }
  sel.removeAllRanges();
}
document.addEventListener('mouseup', () => { if (['hl', 'ul', 'st'].includes(tool)) setTimeout(applyMarkup, 0); });

// Toolbar
document.querySelectorAll('.tool').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
SWATCHES.forEach((c, i) => {
  const b = document.createElement('button');
  b.className = 'sw' + (i === 0 ? ' on' : '');
  b.style.background = c;
  b.title = c;
  b.onclick = () => { color = c; document.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === b)); updateCursor(); };
  $('swatches').append(b);
});
$('width').oninput = (e) => { width = +e.target.value; };
$('textSize').oninput = (e) => {
  textSize = +e.target.value;
  $('textSizeVal').textContent = textSize;
  if (editing) { editing.size = textSize; editing.n.style.fontSize = noteFont(textSize); }
};
$('textSize').onblur = (e) => { if (editing && e.relatedTarget !== editing.n) editing.finish(); }; // leaving the slider for anywhere but the note ends the edit
$('textSize').onchange = () => editing?.n.focus(); // give the note its cursor back after dragging the slider
$('undo').onclick = undo;
$('redo').onclick = redoIt;
$('clear').onclick = clearAll;
addEventListener('keydown', (e) => {
  if (e.target.isContentEditable) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redoIt() : undo(); }
  else if (e.key === 'Escape') { setTool('select'); $('menu').hidden = true; }
});

$('export').onclick = async () => {
  if (!pdf) return note('Open a PDF first.', true);
  note('Building the annotated PDF…');
  try {
    await textReady; // makes sure every page size is known
    const bytes = await pdf.getData();
    const { exportAnnotated } = await import(chrome.runtime.getURL('pdfexport.js'));
    const sizes = Object.fromEntries(pages.map((p) => [p.n, { W: p.W, H: p.H }]));
    const out = await exportAnnotated(bytes, ann, sizes);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out.bytes], { type: 'application/pdf' }));
    a.download = ($('title').textContent.replace(/\.pdf$/i, '') || 'document') + '-annotated.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    note(out.skipped ? `Saved. ${out.skipped} annotation(s) on rotated pages were left out.` : 'Saved the annotated PDF.');
  } catch (e) { note('Could not save the PDF: ' + (e?.message || e), true); }
};

// ----- reading -----

async function readFrom(startPage) {
  if (!pages.length) return note('Open a PDF first.', true);
  note('Preparing text…');
  await textReady;
  const range = document.createRange();
  range.setStartBefore(startPage.div);
  range.setEndAfter(pages[pages.length - 1].div);
  const text = window.__rrApi?.root($('pages'), range) || '';
  if (text.replace(/\s/g, '').length < 30) return note('No selectable text found in this PDF (it may be scanned).', true);
  note('Ready');
  cmd('read-text', { text });
}

$('readAll').onclick = () => readFrom(pages[0]);
$('readHere').onclick = () => pages.length && readFrom(currentPage());
$('readSel').onclick = () => {
  const t = String(getSelection()).trim();
  if (!t) return note('Select some text in the PDF first.', true);
  window.__rrApi?.selection();
  note('Ready');
  cmd('read-text', { text: t });
};
$('pause').onclick = () => {
  if (isPlaying()) return cmd('toggle-pause');
  if (String(getSelection()).trim()) return $('readSel').click();
  if (pages.length) readFrom(currentPage()); else note('Open a PDF first.', true);
};
$('stop').onclick = () => cmd('stop');
$('prev').onclick = () => cmd('skip', { delta: -1 });
$('next').onclick = () => cmd('skip', { delta: 1 });

// ----- picking a file -----
async function openFile(file) {
  if (!file) return;
  openDoc({ data: new Uint8Array(await file.arrayBuffer()) }, file.name);
}
$('file').onchange = (e) => openFile(e.target.files[0]);
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', () => document.body.classList.remove('drag'));
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drag'); openFile(e.dataTransfer.files[0]); });

chrome.storage.session.get('state').then((r) => { state = r.state || state; paint(); });
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'session' && ch.state) { state = ch.state.newValue || { status: 'idle' }; paint(); } });

const src = new URLSearchParams(location.search).get('src');
if (src) openDoc({ url: src }, decodeURIComponent(src.split('/').pop().split('?')[0]) || 'PDF');

// ----- menu, page number, zoom -----
$('menuBtn').onclick = (e) => { e.stopPropagation(); $('menu').hidden = !$('menu').hidden; };
$('menu').addEventListener('click', () => setTimeout(() => { $('menu').hidden = true; }, 0));
document.addEventListener('click', (e) => { if (!e.target.closest('#menu')) $('menu').hidden = true; });

$('zoomIn').onclick = () => stepZoom(1);
$('zoomOut').onclick = () => stepZoom(-1);
$('fit').onclick = fitWidth;
addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey) || !pages.length) return;
  e.preventDefault();
  setZoom(zoom * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01));
}, { passive: false });
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.target.isContentEditable || e.target.tagName === 'INPUT') return;
  if (e.key === '=' || e.key === '+') { e.preventDefault(); stepZoom(1); }
  else if (e.key === '-') { e.preventDefault(); stepZoom(-1); }
  else if (e.key === '0') { e.preventDefault(); setZoom(1); }
});

const goTo = (n) => {
  const p = pages[Math.min(pages.length, Math.max(1, n)) - 1];
  if (p) scrollBy(0, p.div.getBoundingClientRect().top - headH() - 10);
};
$('pageNum').addEventListener('keydown', (e) => { if (e.key === 'Enter') { goTo(parseInt($('pageNum').value, 10) || 1); $('pageNum').blur(); } });
$('pageNum').addEventListener('focus', (e) => e.target.select());
let raf = 0;
addEventListener('scroll', () => {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const cp = currentPage();
    if (cp && document.activeElement !== $('pageNum')) $('pageNum').value = cp.n;
  });
}, { passive: true });
addEventListener('resize', () => { if (pages.length) renderVisible(); });

setTool('select');
paint();
