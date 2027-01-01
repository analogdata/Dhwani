// Phonon 31m (Gradium, Apache-2.0) via the phonon-tts WebAssembly package.
// The runtime ships inside the extension; the ~65 MB model downloads once from Hugging Face
// and is then served from the browser's Cache API.
import { chunkText } from './chunker.js';
import { genderOf } from './voices.js';

const AHEAD_SECONDS = 15;    // how far synthesis may run ahead of playback
const PREROLL_SECONDS = 0.3; // audio to collect before starting, so playback does not stutter
const IDLE_MS = 5 * 60 * 1000; // free the model's memory after this long without reading
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Engine {
  constructor({ phononUrl, onState }) {
    this.phononUrl = phononUrl;
    this.onState = onState;
    this.tts = null;
    this.loading = null;
    this.ctx = null;
    this.sources = new Set();
    this.abort = null;
    this.session = 0;
    this.nextTime = 0;
    this.paused = false;
    this.active = false;
    this.chunks = [];
    this.opts = {};
    this.cur = 0;
    this.marks = [];
    this.markedChunk = -1;
    this.ticker = null;
    this.idleTimer = null;
    this.catalogReady = Promise.resolve();
    this.catalog = new Map();  // extra voices from gradium/phonon-voices: name -> file URL
    this.genders = new Map();  // name -> 'Female' | 'Male'
  }

  #voiceList() {
    const names = [...new Set([...this.tts.voices, ...[...this.catalog.keys()].sort((a, b) => a.localeCompare(b))])];
    return names.map((name) => ({ name, gender: this.genders.get(name) ?? genderOf(name) }));
  }

  load() {
    clearTimeout(this.idleTimer);
    if (this.tts) return Promise.resolve();
    if (this.loading) return this.loading;
    const files = new Map();
    const onProgress = ({ file, loaded, total }) => {
      if (!total) return;
      files.set(file, { loaded, total });
      let l = 0, t = 0;
      for (const f of files.values()) { l += f.loaded; t += f.total; }
      this.onState({ status: 'loading', progress: t ? l / t : 0 });
    };
    this.onState({ status: 'loading', progress: 0 });
    this.loading = import(this.phononUrl)
      .then(({ PhononTTS }) => PhononTTS.load({ lang: 'en', quant: 'q8', device: 'cpu', onProgress }))
      .then((t) => {
        this.tts = t;
        this.onState({ voices: this.#voiceList(), threads: t.threads, ready: true });
        this.catalogReady = this.catalog.size ? Promise.resolve() : this.loadCatalog().catch((err) => console.warn('voice catalog failed', err));
        if (!this.active) this.#armIdle();
      })
      .finally(() => { this.loading = null; });
    return this.loading;
  }

  // The voice catalog lists many more English voices. Each is a small file fetched on first use.
  async loadCatalog() {
    const BASE = 'https://huggingface.co/gradium/phonon-voices/resolve/main/';
    const res = await fetch(BASE + 'voices.jsonl');
    if (!res.ok) throw new Error('voice catalog HTTP ' + res.status);
    const rows = (await res.text()).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    for (const r of rows) {
      const name = r.name || r.voice || r.id;
      let file = r.file || r.path || r.filename || r.url;
      const lang = String(r.language || r.lang || 'en').toLowerCase();
      if (!name || !file || !(lang.startsWith('en') || lang === 'english')) continue;
      if (!/^https?:/.test(file)) {
        if (!file.includes('/')) file = 'voices/' + file;
        if (!file.endsWith('.safetensors')) file += '.safetensors';
        file = BASE + file;
      }
      if (!this.tts.voices.includes(name)) { this.catalog.set(String(name), file); this.genders.set(String(name), genderOf(String(name), r)); }
    }
    this.onState({ voices: this.#voiceList() });
  }

  async speak(text, opts = {}) {
    this.stop(false);
    this.opts = opts;
    this.chunks = chunkText(text, { max: 280, merge: false }); // one sentence per chunk, so we can highlight and skip
    if (!this.chunks.length) return;
    await this.#run(0, ++this.session);
  }

  async #run(start, id) {
    const { voice, speed = 1 } = this.opts;
    this.active = true;
    clearTimeout(this.idleTimer);
    await this.load();
    if (id !== this.session) return;

    this.ctx ??= new AudioContext({ sampleRate: this.tts.sampleRate });
    await this.ctx.resume();
    this.paused = false;
    const rate = Math.min(1.6, Math.max(0.6, speed)); // playback rate: also shifts pitch slightly
    // The saved voice may come from the catalog, which loads just after the model: wait for it.
    if (voice && !this.tts.voices.includes(voice)) await this.catalogReady;
    if (id !== this.session) return;
    if (voice && !this.tts.voices.includes(voice) && this.catalog.has(voice)) {
      this.onState({ status: 'loading', progress: undefined });
      await this.tts.addVoice(voice, this.catalog.get(voice));
      if (id !== this.session) return;
    }
    const useVoice = voice && this.tts.voices.includes(voice) ? voice : undefined;

    const ac = (this.abort = new AbortController());
    this.marks = []; this.markedChunk = -1; this.cur = start;
    this.#startTicker();
    this.onState({ status: 'speaking', total: this.chunks.length, current: { i: start, text: this.chunks[start] } });

    let pending = [], pendingDur = 0, started = false, last = null;
    const flush = () => {
      for (const { pcm, i } of pending) {
        if (!started) { this.nextTime = this.ctx.currentTime + 0.05; started = true; }
        last = this.#schedule(pcm, rate, i);
      }
      pending = []; pendingDur = 0;
    };

    try {
      for (let i = start; i < this.chunks.length; i++) {
        if (id !== this.session) return;
        const speech = this.tts.stream(this.chunks[i], { voice: useVoice, signal: ac.signal });
        for await (const pcm of speech) {
          if (id !== this.session) break;
          while (started && id === this.session && this.nextTime - this.ctx.currentTime > AHEAD_SECONDS) await sleep(200);
          if (id !== this.session) break;
          pending.push({ pcm, i });
          pendingDur += pcm.length / this.tts.sampleRate / rate;
          if (started || pendingDur >= PREROLL_SECONDS) flush();
        }
      }
    } catch (e) {
      if (id === this.session) throw e; // aborted streams throw when we stopped on purpose
      return;
    }
    if (id !== this.session) return;
    flush();
    const finish = () => { if (id === this.session) { this.active = false; clearInterval(this.ticker); this.onState({ status: 'idle' }); this.#armIdle(); } };
    if (last) last.onended = () => { this.sources.delete(last); finish(); };
    else finish();
  }

  #schedule(pcm, rate, i) {
    const buf = this.ctx.createBuffer(1, pcm.length, this.tts.sampleRate);
    buf.copyToChannel(pcm, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(this.ctx.destination);
    const start = Math.max(this.nextTime, this.ctx.currentTime + 0.02);
    src.start(start);
    this.nextTime = start + buf.duration / rate;
    if (this.markedChunk !== i) { this.markedChunk = i; this.marks.push({ t: start, i }); }
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
    return src;
  }

  // Tells the page which sentence is audible right now (the audio clock freezes while paused).
  #startTicker() {
    clearInterval(this.ticker);
    this.ticker = setInterval(() => {
      if (!this.ctx) return;
      while (this.marks.length && this.ctx.currentTime >= this.marks[0].t - 0.02) {
        const m = this.marks.shift();
        this.cur = m.i;
        this.onState({ current: { i: m.i, text: this.chunks[m.i] }, total: this.chunks.length });
      }
    }, 100);
  }

  skip(delta) {
    if (!this.active || !this.chunks.length) return;
    const t = this.cur + delta;
    if (t >= this.chunks.length) return this.stop();
    const chunks = this.chunks, opts = this.opts;
    this.stop(false);
    this.chunks = chunks; this.opts = opts;
    this.#run(Math.max(0, t), ++this.session).catch((e) => this.onState({ status: 'error', error: String(e?.message || e) }));
  }

  pause() { if (this.ctx && this.sources.size) { this.paused = true; this.ctx.suspend(); this.onState({ status: 'paused' }); } }
  resume() { if (this.ctx && this.paused) { this.paused = false; this.ctx.resume(); this.onState({ status: 'speaking' }); } }

  stop(notify = true) {
    this.session++;
    this.active = false;
    clearInterval(this.ticker);
    this.marks = [];
    try { this.abort?.abort(); } catch {}
    this.abort = null;
    for (const s of this.sources) { s.onended = null; try { s.stop(); } catch {} }
    this.sources.clear();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    this.paused = false;
    if (notify) { this.onState({ status: 'idle' }); this.#armIdle(); }
  }

  #armIdle() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.unload(), IDLE_MS);
  }

  // Drops the model and the audio device so the browser can reclaim the memory. The next read
  // reloads it from the browser cache (a second or two, no download).
  async unload() {
    if (this.active || !this.tts) return;
    const t = this.tts;
    this.tts = null;
    try { t.dispose(); } catch {}
    try { await this.ctx?.close(); } catch {}
    this.ctx = null;
    this.sources.clear();
  }

  // Deletes the downloaded model files. Returns whether anything was removed.
  async clearModelCache() {
    this.stop(false);
    clearTimeout(this.idleTimer);
    await this.unload();
    const { clearCache } = await import(this.phononUrl);
    return clearCache();
  }
}
