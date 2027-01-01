import { chunkText, looksNonLatin } from './chunker.js';

const DEFAULTS = { engine: 'phonon', voice: 'default', speed: 1, floating: false, hiddenSites: [] };
const MAX_CHARS = 150000; // whole PDFs and long pages
// Lets the content script (floating button, highlighting) read the playback state.
chrome.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });

// ---------- state (kept in storage.session so the popup and a restarted worker agree) ----------
let queue = Promise.resolve();
function setState(patch) {
  queue = queue.then(async () => {
    const cur = (await chrome.storage.session.get('state')).state || { status: 'idle' };
    const next = { ...cur, ...patch };
    if (patch.status && patch.status !== 'loading') delete next.progress;
    if (patch.status && patch.status !== 'error') delete next.error;
    if (patch.status === 'idle' || patch.status === 'error') { delete next.current; delete next.index; delete next.preloading; }
    await chrome.storage.session.set({ state: next });
    updateBadge(next);
    return next;
  });
  return queue;
}
const getState = async () => (await chrome.storage.session.get('state')).state || { status: 'idle' };

function updateBadge(s) {
  const text = { loading: s.progress != null ? Math.round(s.progress * 100) + '%' : '…', speaking: '▶', paused: '❚❚', error: '!' }[s.status] || '';
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: s.status === 'error' ? '#ef4444' : '#f59e0b' });
  chrome.action.setBadgeTextColor?.({ color: '#0f172a' });
}

const getSettings = () => chrome.storage.sync.get(DEFAULTS);

// ---------- offscreen engine ----------
async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (ctx.length) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['AUDIO_PLAYBACK', 'WORKERS'],
    justification: 'Run the local text-to-speech model and play the audio.',
  });
}
async function toOffscreen(msg) {
  await ensureOffscreen();
  // The page registers its listener right after it starts; retry briefly.
  for (let i = 0; i < 20; i++) {
    try { await chrome.runtime.sendMessage({ target: 'offscreen', ...msg }); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
}
async function offscreenExists() {
  return (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;
}

// ---------- browser (built-in) voice ----------
async function playBrowser(chunks, from, speed) {
  chrome.tts.stop();
  await setState({ status: 'speaking', engineUsed: 'browser', index: from, total: chunks.length, current: { i: from, text: chunks[from] } });
  chunks.slice(from).forEach((c, k) => {
    const i = from + k;
    chrome.tts.speak(c, {
      rate: speed,
      enqueue: k > 0,
      onEvent: (e) => {
        if (e.type === 'start') setState({ index: i, current: { i, text: c } });
        else if (e.type === 'end' && i === chunks.length - 1) setState({ status: 'idle' });
        else if (e.type === 'error') setState({ status: 'error', error: e.errorMessage || 'Browser voice failed' });
      }
    });
  });
}
async function speakBrowser(text, { speed }) {
  const chunks = chunkText(text, { max: 200, merge: false }); // short chunks avoid the ~15 s cut-off on network voices
  await chrome.storage.session.set({ browserChunks: chunks });
  if (chunks.length) await playBrowser(chunks, 0, speed);
}

// ---------- public actions ----------
async function speak(raw, opts = {}) {
  const text = String(raw || '').replace(/[ \t\f\v\r]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim().slice(0, MAX_CHARS);
  if (!text) return;
  await stop(false);
  const s = await getSettings();
  if (opts.voice) s.voice = opts.voice;
  await chrome.storage.session.set({ lastText: text });
  const useBrowser = !opts.forcePhonon && (s.engine === 'browser' || looksNonLatin(text));
  if (useBrowser) { await setState({ notice: null }); return speakBrowser(text, s); }
  await setState({ status: 'loading', engineUsed: 'phonon', notice: null, modelError: false });
  await toOffscreen({ type: 'speak', text, voice: s.voice, speed: s.speed });
}

async function stop(updateState = true) {
  chrome.tts.stop();
  if (await offscreenExists()) await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
  if (updateState) await setState({ status: 'idle' });
}

async function togglePause() {
  const st = await getState();
  const paused = st.status === 'paused';
  if (st.status !== 'speaking' && !paused) return;
  if (st.engineUsed === 'browser') {
    if (paused) { chrome.tts.resume(); setState({ status: 'speaking' }); } else { chrome.tts.pause(); setState({ status: 'paused' }); }
  } else {
    await chrome.runtime.sendMessage({ target: 'offscreen', type: paused ? 'resume' : 'pause' }).catch(() => {});
  }
}

// Jump to the next (+1) or previous (-1) sentence.
async function skip(delta) {
  const st = await getState();
  if (st.status !== 'speaking' && st.status !== 'paused') return;
  if (st.engineUsed === 'browser') {
    const { browserChunks: ch } = await chrome.storage.session.get('browserChunks');
    if (!ch) return;
    const t = (st.index ?? 0) + delta;
    if (t >= ch.length) return stop();
    return playBrowser(ch, Math.max(0, t), (await getSettings()).speed);
  }
  await chrome.runtime.sendMessage({ target: 'offscreen', type: 'skip', delta }).catch(() => {});
}

// ---------- reading selections and whole pages ----------
async function getSelection(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      const s = String(getSelection());
      if (s.trim()) return s;
      const el = document.activeElement;
      if (el && typeof el.selectionStart === 'number' && el.selectionEnd > el.selectionStart) return el.value.slice(el.selectionStart, el.selectionEnd);
      return '';
    }
  });
  const hit = results.find((r) => r.result && r.result.trim());
  return { text: hit?.result || '', frameId: hit?.frameId ?? 0 };
}

// Puts the helper script in the frame so it can highlight the sentence being read.
// mode 'selection' remembers the selection; 'page' also returns the readable text of the page.
async function attachScope(tabId, frameId, mode) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ['content.js'] });
    return await chrome.tabs.sendMessage(tabId, { type: 'rr-scope', mode }, { frameId });
  } catch { return null; }
}

async function readSelectionOf(tab) {
  if (!tab?.id) return;
  if (/\.pdf($|[?#])/i.test(tab.url || '')) { chrome.tabs.create({ url: chrome.runtime.getURL('pdfreader.html') + '?src=' + encodeURIComponent(tab.url) }); await setState({ notice: 'Opened this PDF in the Dhwani viewer, where its text can be selected and read.' }); return; }
  let found;
  try { found = await getSelection(tab.id); }
  catch { await setState({ status: 'error', error: "Can't read this page (browser pages and the Web Store are off-limits)." }); return; }
  if (found.text.trim()) { await attachScope(tab.id, found.frameId, 'selection'); return speak(found.text); }
  const st = await getState();
  if (st.status === 'speaking' || st.status === 'paused' || st.status === 'loading') return stop();
  await setState({ status: 'error', error: 'No text selected. If this is a PDF or canvas reader, paste its text in the box below.' });
}

async function readPageOf(tab) {
  if (!tab?.id) return;
  let best = null;
  try {
    const injected = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] });
    for (const { frameId } of injected) {
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'rr-scope', mode: 'page' }, { frameId }).catch(() => null);
      if (res && (!best || (res.text || '').length > best.text.length)) best = { text: res.text || '', frameId };
    }
  } catch {}
  if (!best) { await setState({ status: 'error', error: "Can't read this page (browser pages and the Web Store are off-limits)." }); return; }
  if (best.text.replace(/\s/g, '').length < 30) { await setState({ status: 'error', error: "Couldn't find readable text on this page. If it is a PDF or canvas reader, paste the text in the box below." }); return; }
  await attachScope(tab.id, best.frameId, 'page'); // rebuild the scope in the winning frame only, for highlighting
  return speak(best.text);
}

const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

// ---------- optional floating button (content script, only when the user opts in) ----------
const FLOAT_ID = 'rr-floater';
async function syncFloating() {
  try {
    const { floating } = await chrome.storage.sync.get({ floating: false });
    const has = await chrome.permissions.contains({ origins: ['<all_urls>'] });
    const reg = await chrome.scripting.getRegisteredContentScripts({ ids: [FLOAT_ID] });
    if (floating && has) {
      // allFrames: course players and readers often live in an iframe inside the page.
      if (!reg.length || !reg[0].allFrames) {
        if (reg.length) await chrome.scripting.unregisterContentScripts({ ids: [FLOAT_ID] });
        await chrome.scripting.registerContentScripts([{ id: FLOAT_ID, matches: ['<all_urls>'], js: ['content.js'], runAt: 'document_idle', allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: true }]);
        for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })) {
          chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['content.js'] }).catch(() => {});
        }
      }
    } else if (reg.length) {
      await chrome.scripting.unregisterContentScripts({ ids: [FLOAT_ID] });
    }
  } catch (e) { console.warn('floating button sync failed', e); }
}

// ---------- wiring ----------
function setup() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'read-aloud', title: 'Read aloud', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'read-page', title: 'Read this page aloud', contexts: ['page'] });
  });
  chrome.storage.session.set({ state: { status: 'idle' } });
  syncFloating();
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(() => { chrome.storage.session.set({ state: { status: 'idle' } }); syncFloating(); });
chrome.permissions.onAdded.addListener(syncFloating);
chrome.permissions.onRemoved.addListener(syncFloating);
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'sync' && ch.floating) syncFloating(); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'read-aloud') {
    if (tab?.id) await attachScope(tab.id, info.frameId || 0, 'selection');
    speak(info.selectionText);
  } else if (info.menuItemId === 'read-page') readPageOf(tab);
});

chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd === 'read-selection') readSelectionOf(tab || (await activeTab()));
  else if (cmd === 'read-page') readPageOf(tab || (await activeTab()));
  else if (cmd === 'toggle-pause') togglePause();
  else if (cmd === 'next-sentence') skip(1);
  else if (cmd === 'prev-sentence') skip(-1);
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.target === 'background' && msg.type === 'engine-state') {
    const { target, type, ...st } = msg;
    if (st.voices) { chrome.storage.local.set({ voices: st.voices }); delete st.voices; }
    if (st.status === 'error') return handleEngineError(st.error);
    setState(st);
    return;
  }
  if (msg.type !== 'cmd') return;
  (async () => {
    if (msg.cmd === 'read-selection') readSelectionOf(await activeTab());
    else if (msg.cmd === 'read-page') readPageOf(await activeTab());
    else if (msg.cmd === 'toggle-pause') togglePause();
    else if (msg.cmd === 'stop') stop();
    else if (msg.cmd === 'skip') skip(msg.delta < 0 ? -1 : 1);
    else if (msg.cmd === 'read-text') speak(msg.text);
    else if (msg.cmd === 'preview') speak('Hello! This is how I sound when reading your selected text aloud.', { voice: msg.voice, forcePhonon: true });
    else if (msg.cmd === 'preload') { await setState({ status: 'loading', engineUsed: 'phonon', preloading: true, modelError: false, notice: null }); await toOffscreen({ type: 'preload' }); }
    else if (msg.cmd === 'clear-cache') { await stop(false); await toOffscreen({ type: 'clear-cache' }); }
  })();
});

// If the local model can't load (offline first run, blocked download, low memory), keep the user reading.
async function handleEngineError(error) {
  console.error('Engine error:', error);
  const st = await getState();
  const msg = /fetch|network|HTTP|offline|Failed to load|ERR_|abort/i.test(String(error))
    ? "Couldn't download the voice model. Check your internet connection, or whether huggingface.co is blocked, then retry."
    : 'The Phonon voice failed to start (' + error + ').';
  const { lastText } = await chrome.storage.session.get('lastText');
  if (!st.preloading && lastText && (st.status === 'loading' || st.status === 'speaking')) {
    await setState({ notice: msg + ' Using your browser voice for now.', modelError: true });
    speakBrowser(lastText, await getSettings());
  } else {
    setState({ status: 'error', error: msg, modelError: true });
  }
}
