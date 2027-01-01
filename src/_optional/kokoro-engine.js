// Kokoro-82M (Apache-2.0) running locally via ONNX Runtime Web (WASM). No server involved.
import { KokoroTTS, env as kokoroEnv } from 'kokoro-js';
import { env as tfEnv } from '@huggingface/transformers';
import { chunkText } from './chunker.js';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const AHEAD_SECONDS = 12; // how far generation may run ahead of playback
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Engine {
  constructor({ wasmPath, onState }) {
    kokoroEnv.wasmPaths = wasmPath;
    tfEnv.allowLocalModels = false;
    tfEnv.useBrowserCache = true; // model is downloaded once, then served from Cache Storage
    this.onState = onState;
    this.tts = null;
    this.loading = null;
    this.ctx = null;
    this.sources = new Set();
    this.session = 0;
    this.nextTime = 0;
    this.paused = false;
  }

  load() {
    if (this.tts) return Promise.resolve();
    if (this.loading) return this.loading;
    const files = new Map();
    const progress_callback = (p) => {
      if (p.status === 'progress' && p.total) {
        files.set(p.file, { loaded: p.loaded, total: p.total });
        let loaded = 0, total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        this.onState({ status: 'loading', progress: total ? loaded / total : 0 });
      }
    };
    this.onState({ status: 'loading', progress: 0 });
    this.loading = KokoroTTS.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'wasm', progress_callback })
      .then((t) => { this.tts = t; })
      .finally(() => { this.loading = null; });
    return this.loading;
  }

  async speak(text, { voice = 'af_heart', speed = 1 } = {}) {
    this.stop(false);
    const id = ++this.session;
    const chunks = chunkText(text);
    if (!chunks.length) { this.onState({ status: 'idle' }); return; }

    await this.load();
    if (id !== this.session) return;

    this.ctx ??= new AudioContext({ sampleRate: 24000 });
    await this.ctx.resume();
    this.paused = false;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.onState({ status: 'speaking', index: 0, total: chunks.length });

    let last = null;
    for (let i = 0; i < chunks.length; i++) {
      while (id === this.session && this.nextTime - this.ctx.currentTime > AHEAD_SECONDS) await sleep(250);
      if (id !== this.session) return;
      const out = await this.tts.generate(chunks[i], { voice, speed });
      if (id !== this.session) return;
      last = this.#schedule(out.audio, out.sampling_rate, id, i, chunks.length);
    }
    if (last) last.onended = () => { this.sources.delete(last); if (id === this.session) this.onState({ status: 'idle' }); };
  }

  #schedule(samples, rate, id, index, total) {
    const buf = this.ctx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.ctx.destination);
    const start = Math.max(this.nextTime, this.ctx.currentTime + 0.02);
    src.start(start);
    this.nextTime = start + buf.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      if (id === this.session && !this.paused) this.onState({ status: 'speaking', index: index + 1, total });
    };
    return src;
  }

  pause() { if (this.ctx && this.sources.size) { this.paused = true; this.ctx.suspend(); this.onState({ status: 'paused' }); } }
  resume() { if (this.ctx && this.paused) { this.paused = false; this.ctx.resume(); this.onState({ status: 'speaking' }); } }

  stop(notify = true) {
    this.session++;
    for (const s of this.sources) { s.onended = null; try { s.stop(); } catch {} }
    this.sources.clear();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    this.paused = false;
    if (notify) this.onState({ status: 'idle' });
  }
}
