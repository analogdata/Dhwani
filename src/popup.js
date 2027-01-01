const $ = (id) => document.getElementById(id);
const DEFAULTS = { engine: 'phonon', voice: 'default', speed: 1, floating: false, hiddenSites: [] };
const cmd = (c, extra) => chrome.runtime.sendMessage({ type: 'cmd', cmd: c, ...extra });
let host = '';

async function init() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  fillVoices((await chrome.storage.local.get('voices')).voices, s.voice);
  $('speed').value = s.speed;
  $('speedVal').textContent = Number(s.speed).toFixed(1) + '×';
  setEngine(s.engine === 'browser' ? 'browser' : 'phonon');

  const tab = (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  try { const u = new URL(tab.url); if (/^https?:$/.test(u.protocol)) host = u.hostname; } catch {}
  $('floating').checked = !!s.floating && (await chrome.permissions.contains({ origins: ['<all_urls>'] }));
  refreshSiteRow(s.hiddenSites);
  const isPdf = /\.pdf($|[?#])/i.test(tab?.url || '');
  $('openPdf').textContent = isPdf ? 'Open this PDF in the reader (selectable text)' : 'Open a PDF in the reader…';
  $('openPdf').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('pdfreader.html') + (isPdf ? '?src=' + encodeURIComponent(tab.url) : '') });

  $('floating').onchange = async (e) => {
    const note = $('floatNote');
    note.hidden = true;
    if (e.target.checked) {
      await chrome.storage.sync.set({ floating: true });
      const ok = await chrome.permissions.request({ origins: ['<all_urls>'] });
      if (!ok) { e.target.checked = false; await chrome.storage.sync.set({ floating: false }); note.textContent = 'Permission was not granted, so the floating button stays off.'; note.hidden = false; }
      else { note.textContent = 'On. Reload open tabs if the button does not appear there.'; note.hidden = false; }
    } else {
      await chrome.storage.sync.set({ floating: false });
      chrome.permissions.remove({ origins: ['<all_urls>'] }).catch(() => {});
    }
    refreshSiteRow();
  };
  $('siteOff').onchange = async (e) => {
    const list = new Set((await chrome.storage.sync.get({ hiddenSites: [] })).hiddenSites);
    e.target.checked ? list.add(host) : list.delete(host);
    await chrome.storage.sync.set({ hiddenSites: [...list] });
  };

  $('read').onclick = () => cmd('read-selection');
  $('readPage').onclick = () => cmd('read-page');
  $('pause').onclick = () => cmd('toggle-pause');
  $('stop').onclick = () => cmd('stop');
  $('prev').onclick = () => cmd('skip', { delta: -1 });
  $('next').onclick = () => cmd('skip', { delta: 1 });
  $('preview').onclick = () => cmd('preview', { voice: $('voice').value });
  $('preload').onclick = () => cmd('preload');
  $('retry').onclick = () => cmd('preload');
  $('clearCache').onclick = () => cmd('clear-cache');
  $('readPaste').onclick = () => { const t = $('pasteText').value.trim(); if (t) cmd('read-text', { text: t }); };
  $('voice').onchange = (e) => { chrome.storage.sync.set({ voice: e.target.value }); $('vcount').textContent = 'Saved as your default voice'; };
  $('speed').oninput = (e) => { $('speedVal').textContent = Number(e.target.value).toFixed(1) + '×'; };
  $('speed').onchange = (e) => chrome.storage.sync.set({ speed: Number(e.target.value) });
  document.querySelectorAll('#engine button').forEach((b) => (b.onclick = () => { setEngine(b.dataset.v); chrome.storage.sync.set({ engine: b.dataset.v }); }));

  refreshModel();
  render((await chrome.storage.session.get('state')).state || { status: 'idle' });
  chrome.storage.onChanged.addListener(async (ch, area) => {
    if (area === 'session' && ch.state) { render(ch.state.newValue || { status: 'idle' }); refreshModel(); }
    if (area === 'local' && ch.voices) fillVoices(ch.voices.newValue, (await chrome.storage.sync.get(DEFAULTS)).voice);
  });
}

// The model is stored in the browser cache, which the popup can inspect directly.
async function refreshModel() {
  let have = false;
  try {
    if (await caches.has('phonon-tts-v1')) {
      const keys = await (await caches.open('phonon-tts-v1')).keys();
      have = keys.some((r) => /model\.q8\.gguf|model\.safetensors|\.gguf/.test(r.url));
    }
  } catch {}
  $('modelOk').hidden = !have;
  $('clearCache').hidden = !have;
  $('preload').hidden = have;
}

async function refreshSiteRow(list) {
  const s = list ? { hiddenSites: list } : await chrome.storage.sync.get({ hiddenSites: [] });
  $('siteRow').hidden = !($('floating').checked && host);
  $('siteLabel').textContent = 'Hide on ' + host;
  $('siteOff').checked = s.hiddenSites.includes(host);
}

// The voice list comes from the model and its catalog, so it appears after the first load.
// Voices are grouped as Female / Male; anything we cannot tell is listed under Other.
function fillVoices(list, current) {
  const items = (Array.isArray(list) && list.length ? list : [{ name: 'default', gender: '' }]).map((v) => (typeof v === 'string' ? { name: v, gender: '' } : v));
  if (current && !items.some((v) => v.name === current)) items.push({ name: current, gender: '' }); // keep showing your saved voice until the list loads
  const groups = { Female: [], Male: [], Other: [] };
  for (const v of items) (groups[v.gender] || groups.Other).push(v);
  const sel = $('voice');
  sel.replaceChildren();
  for (const [g, arr] of Object.entries(groups)) {
    if (!arr.length) continue;
    arr.sort((a, b) => (a.name === 'default' ? -1 : b.name === 'default' ? 1 : a.name.localeCompare(b.name)));
    const og = document.createElement('optgroup');
    og.label = g === 'Other' ? 'Other AI voices' : g + ' voices';
    for (const v of arr) {
      const o = document.createElement('option');
      o.value = v.name;
      o.textContent = v.name === 'default' ? 'Default voice' : g === 'Other' ? v.name : `${v.name} (${g})`;
      og.append(o);
    }
    sel.append(og);
  }
  sel.value = items.some((v) => v.name === current) ? current : items[0].name;
  const n = (g) => groups[g].length;
  $('vcount').textContent = items.length > 1 ? `${items.length} voices · ${n('Female')} female · ${n('Male')} male` : 'More voices appear after the first load';
}

function setEngine(v) {
  document.querySelectorAll('#engine button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  $('phononOnly').hidden = v !== 'phonon';
}

function render(st) {
  const playing = st.status === 'speaking' || st.status === 'paused';
  const busy = playing || st.status === 'loading';
  $('pause').disabled = !playing;
  $('pause').textContent = st.status === 'paused' ? 'Resume' : 'Pause';
  $('stop').disabled = !busy;
  $('prev').disabled = $('next').disabled = !playing;
  $('barWrap').hidden = !(st.status === 'loading' && st.progress != null);
  if (st.progress != null) $('bar').style.width = Math.round(st.progress * 100) + '%';
  const el = $('status');
  el.classList.toggle('err', st.status === 'error');
  let t = 'Ready';
  if (st.status === 'loading') t = st.progress != null && st.progress < 1 ? `Downloading voice model… ${Math.round(st.progress * 100)}% (one time only)` : 'Starting voice…';
  else if (st.status === 'speaking') t = st.current && st.total ? `Reading sentence ${st.current.i + 1} of ${st.total}` : 'Reading…';
  else if (st.status === 'paused') t = st.current && st.total ? `Paused at sentence ${st.current.i + 1} of ${st.total}` : 'Paused';
  else if (st.status === 'error') t = st.error || 'Something went wrong';
  else if (st.notice) t = st.notice;
  el.textContent = t;
  $('retry').hidden = !st.modelError || busy;
  if (st.status === 'error' && /paste/i.test(st.error || '')) $('pasteBox').open = true;
}
init();
