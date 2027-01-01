// Helper script. It (1) highlights the sentence being read, (2) extracts a page's readable text, and
// (3) shows the optional floating control next to selected text, only if the user turned that on.
(() => {
  if (window.__rajathReader) return;
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) return; // orphaned after an extension reload
  window.__rajathReader = true;

  let floating = false, hiddenSites = [], state = { status: 'idle' }, scope = null;
  const topHost = (() => { try { const o = location.ancestorOrigins; return new URL(o && o.length ? o[o.length - 1] : location.origin).hostname; } catch { return location.hostname; } })();
  const siteOff = () => hiddenSites.includes(topHost) || hiddenSites.includes(location.hostname);

  // ----- reading scope: the text we read, with a map from each character back to the DOM -----
  const BLOCK = 'p,div,li,h1,h2,h3,h4,h5,h6,section,article,td,th,tr,blockquote,pre,figcaption,dd,dt,header,ul,ol,table,form';
  const SKIP = 'script,style,noscript,template,nav,aside,footer,form,button,select,textarea,input,svg,canvas,iframe,[aria-hidden="true"],[hidden],[role=navigation],[role=banner],[role=contentinfo]';

  function buildScope(root, range) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const vis = new Map();
    const ok = (el) => {
      if (vis.has(el)) return vis.get(el);
      let v = true;
      try { v = !el.closest(SKIP) && el.checkVisibility?.({ checkVisibilityCSS: true }) !== false; } catch {}
      vis.set(el, v);
      return v;
    };
    let text = '', lastBlock = null, lastEl = null;
    const nodes = [], offs = [];
    for (let n; (n = walker.nextNode()); ) {
      const el = n.parentElement;
      if (!el || !ok(el)) continue;
      let from = 0, to = n.data.length;
      if (range) {
        if (!range.intersectsNode(n)) continue;
        if (n === range.startContainer) from = range.startOffset;
        if (n === range.endContainer) to = range.endOffset;
      }
      const block = el.closest(BLOCK);
      if (text && block !== lastBlock && !text.endsWith('\n')) {
        if (text.endsWith(' ')) text = text.slice(0, -1) + '\n';
        else { text += '\n'; nodes.push(nodes[nodes.length - 1]); offs.push(offs[offs.length - 1]); }
      }
      // PDF text layers split a line into many spans with no spaces between them.
      if (text && el !== lastEl && el.closest('.textLayer') && !/[ \n]$/.test(text) && !/^\s/.test(n.data) && block === lastBlock) {
        text += ' '; nodes.push(nodes[nodes.length - 1]); offs.push(offs[offs.length - 1]);
      }
      lastBlock = block;
      lastEl = el;
      for (let i = from; i < to; i++) {
        const c = n.data[i];
        if (/\s/.test(c)) { if (text && !/[ \n]$/.test(text)) { text += ' '; nodes.push(n); offs.push(i); } }
        else { text += c; nodes.push(n); offs.push(i); }
      }
    }
    return { text, nodes, offs, cursor: 0, pos: {} };
  }

  function pageRoot() {
    let best = null, len = 0;
    for (const e of document.querySelectorAll('article,main,[role=main]')) {
      const l = (e.innerText || '').length;
      if (l > len) { best = e; len = l; }
    }
    return len > 400 ? best : document.body;
  }

  function makeScope(mode) {
    if (mode === 'page') { scope = buildScope(pageRoot(), null); return { text: scope.text }; }
    const sel = getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const r = sel.getRangeAt(0);
      const root = r.commonAncestorContainer;
      scope = buildScope(root.nodeType === 3 ? root.parentNode : root, r);
    } else scope = null;
    return { ok: !!scope };
  }

  // Used by the PDF reader page, which loads this file as a normal script.
  window.__rrApi = {
    selection: () => makeScope('selection'),
    root: (rootEl, range) => { scope = buildScope(rootEl, range || null); return scope.text; },
  };

  // ----- highlighting (CSS Custom Highlight API, no page DOM changes) -----
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('::highlight(rr-reading){background-color:#fcd34d;color:#000}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch {}

  function findRange(sentence, i) {
    if (!scope) return null;
    const s = sentence.replace(/\s+/g, ' ').trim();
    if (!s) return null;
    let at = scope.pos[i];
    if (at === undefined) {
      at = scope.text.indexOf(s, scope.cursor);
      if (at < 0) at = scope.text.indexOf(s);
      if (at < 0 && s.length > 50) at = scope.text.indexOf(s.slice(0, 40));
      if (at < 0) return null;
      scope.pos[i] = at;
      scope.cursor = at + s.length;
    }
    const end = Math.min(at + s.length, scope.nodes.length) - 1;
    const r = new Range();
    r.setStart(scope.nodes[at], scope.offs[at]);
    r.setEnd(scope.nodes[end], scope.offs[end] + 1);
    return r;
  }

  function highlight(cur) {
    if (!window.CSS?.highlights) return;
    let r = null;
    try { r = cur && findRange(cur.text, cur.i); } catch {}
    if (!r) { CSS.highlights.delete('rr-reading'); return; }
    try {
      CSS.highlights.set('rr-reading', new Highlight(r));
      const b = r.getBoundingClientRect();
      if (b.top < 0 || b.bottom > innerHeight) {
        (r.startContainer.parentElement || document.body).scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } catch {}
  }

  // ----- floating control (opt-in) -----
  const host = document.createElement('rajath-reader-float');
  host.style.cssText = 'all:initial;position:absolute;z-index:2147483647;display:none;';
  const root = host.attachShadow({ mode: 'closed' });
  const I = (d) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="${d}"/></svg>`;
  const ICON = {
    play: I('M3 9v6h4l5 4V5L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z'),
    pause: I('M6 5h4v14H6zm8 0h4v14h-4z'),
    resume: I('M8 5v14l11-7z'),
    stop: I('M6 6h12v12H6z'),
    prev: I('M6 6h2v12H6zm3.5 6 8.5 6V6z'),
    next: I('M16 6h2v12h-2zM6 18l8.5-6L6 6z'),
  };
  root.innerHTML = `<style>
    .bar{display:flex;gap:4px;padding:3px;border-radius:999px;background:#fff;border:1.5px solid #000;box-shadow:0 4px 14px rgb(0 0 0/.25)}
    button{all:unset;box-sizing:border-box;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:#000;background:linear-gradient(135deg,#f59e0b,#fb923c,#fcd34d)}
    button.alt{background:#f1f5f9}
    button:hover{filter:brightness(1.08)}
    button[disabled]{opacity:.5;cursor:default}
    [hidden]{display:none!important}
  </style><div class="bar"><button id="prev" class="alt" title="Previous sentence" hidden></button><button id="main" title="Read aloud"></button><button id="next" class="alt" title="Next sentence" hidden></button><button id="stop" class="alt" title="Stop" hidden></button></div>`;
  const $ = (id) => root.getElementById(id);
  const main = $('main'), stop = $('stop'), prev = $('prev'), next = $('next');
  prev.innerHTML = ICON.prev; next.innerHTML = ICON.next; stop.innerHTML = ICON.stop;
  root.addEventListener('mousedown', (e) => e.preventDefault()); // keep the page selection intact

  const send = (m) => { try { return chrome.runtime.sendMessage(m).catch(() => {}); } catch { host.style.display = 'none'; } };
  const busy = () => ['speaking', 'paused', 'loading'].includes(state.status);
  const enabled = () => floating && !siteOff();

  function selectionInfo() {
    const a = document.activeElement;
    if ((a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && /^(text|search|url|email|tel)$/.test(a.type))) && a.selectionStart !== a.selectionEnd) {
      const r = a.getBoundingClientRect();
      return { text: a.value.slice(a.selectionStart, a.selectionEnd), right: r.right, bottom: r.bottom };
    }
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const rects = sel.getRangeAt(0).getClientRects();
    if (!rects.length) return null;
    const last = rects[rects.length - 1];
    return { text: sel.toString(), right: last.right, bottom: last.bottom };
  }

  function render() {
    const s = state.status;
    main.disabled = s === 'loading';
    main.innerHTML = s === 'speaking' ? ICON.pause : s === 'paused' ? ICON.resume : s === 'loading' ? '…' : ICON.play;
    main.title = s === 'speaking' ? 'Pause' : s === 'paused' ? 'Resume' : s === 'loading' ? 'Loading voice…' : 'Read aloud';
    prev.hidden = next.hidden = stop.hidden = !busy();
  }

  function place() {
    render(); // always refresh the icon first, even when the selection is gone
    if (!enabled()) { host.style.display = 'none'; return; }
    const info = selectionInfo();
    if (!info || !info.text.trim()) { if (!busy()) host.style.display = 'none'; return; }
    const w = busy() ? 140 : 40;
    host.style.left = Math.max(scrollX + 4, Math.min(info.right + scrollX + 6, scrollX + document.documentElement.clientWidth - w - 4)) + 'px';
    host.style.top = info.bottom + scrollY + 6 + 'px';
    host.style.display = 'block';
    render();
  }

  main.addEventListener('click', () => {
    if (state.status === 'speaking' || state.status === 'paused') return send({ type: 'cmd', cmd: 'toggle-pause' });
    const info = selectionInfo();
    if (!info?.text.trim()) return;
    makeScope('selection');
    send({ type: 'cmd', cmd: 'read-text', text: info.text });
  });
  stop.addEventListener('click', () => send({ type: 'cmd', cmd: 'stop' }));
  prev.addEventListener('click', () => send({ type: 'cmd', cmd: 'skip', delta: -1 }));
  next.addEventListener('click', () => send({ type: 'cmd', cmd: 'skip', delta: 1 }));

  let t;
  const soon = () => { clearTimeout(t); t = setTimeout(() => { try { place(); } catch {} }, 30); };
  const ignore = (e) => e.composedPath().includes(host);
  document.addEventListener('mouseup', (e) => { if (!ignore(e)) soon(); }, true);
  document.addEventListener('keyup', (e) => { if (e.key === 'Shift' || (e.key || '').startsWith('Arrow')) soon(); }, true);
  document.addEventListener('selectionchange', () => { try { if (!selectionInfo()) soon(); } catch {} });
  try { (document.documentElement || document).appendChild(host); } catch {}

  // ----- wiring -----
  try {
    chrome.runtime.onMessage.addListener((msg, _s, reply) => {
      if (msg?.type !== 'rr-scope') return;
      try { reply(makeScope(msg.mode)); } catch { try { reply({ ok: false }); } catch {} }
    });
  } catch {}
  try {
    chrome.storage.session.get('state').then((r) => { state = r.state || state; render(); }).catch(() => {});
    chrome.storage.sync.get({ floating: false, hiddenSites: [] }).then((r) => { floating = !!r.floating; hiddenSites = r.hiddenSites || []; if (!enabled()) host.style.display = 'none'; }).catch(() => {});
    chrome.storage.onChanged.addListener((ch, area) => { try {
      if (area === 'session' && ch.state) {
        state = ch.state.newValue || { status: 'idle' };
        if (state.current && scope) highlight(state.current);
        else if (!state.current && window.CSS?.highlights) CSS.highlights.delete('rr-reading');
        render();
        if (host.style.display !== 'none' || busy()) place();
      }
      if (area === 'sync') {
        if (ch.floating) floating = !!ch.floating.newValue;
        if (ch.hiddenSites) hiddenSites = ch.hiddenSites.newValue || [];
        if (!enabled()) host.style.display = 'none';
      }
    } catch {} });
  } catch {}
})();
