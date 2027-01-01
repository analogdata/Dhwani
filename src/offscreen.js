import { Engine } from './engine.js';

const send = (state) => chrome.runtime.sendMessage({ target: 'background', type: 'engine-state', ...state }).catch(() => {});

const engine = new Engine({ phononUrl: chrome.runtime.getURL('phonon/index.js'), onState: send });

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.target !== 'offscreen') return;
  switch (msg.type) {
    case 'speak':
      engine.speak(msg.text, { voice: msg.voice, speed: msg.speed }).catch((e) => {
        console.error(e);
        send({ status: 'error', error: String(e?.message || e) });
      });
      break;
    case 'preload':
      engine.load().then(() => send({ status: 'idle', ready: true, modelError: false })).catch((e) => send({ status: 'error', error: String(e?.message || e) }));
      break;
    case 'clear-cache':
      engine.clearModelCache()
        .then((had) => send({ status: 'idle', ready: false, notice: had ? 'Voice model removed. It downloads again the next time you use Phonon.' : 'No downloaded voice model was found.' }))
        .catch((e) => send({ status: 'error', error: String(e?.message || e) }));
      break;
    case 'skip': engine.skip(msg.delta); break;
    case 'pause': engine.pause(); break;
    case 'resume': engine.resume(); break;
    case 'stop': engine.stop(); break;
  }
});
send({ status: 'idle', engineAlive: true });
