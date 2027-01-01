const { JSDOM } = require('jsdom'); const fs = require('fs'); const assert = require('assert');
const code = fs.readFileSync(require('path').join(__dirname, '..', 'extension', 'content.js'), 'utf8');
function run(html, chromeOverride) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.com/' });
  const w = dom.window;
  const store = { floating: false, hiddenSites: [] };
  w.chrome = chromeOverride === undefined ? { runtime: { id: 'x', sendMessage: () => Promise.resolve(), onMessage: { addListener() {} } }, storage: { session: { get: async () => ({}) }, sync: { get: async () => store }, onChanged: { addListener() {} } } } : chromeOverride;
  w.eval(code); return w;
}
let n = 0; const ok = (m) => { n++; console.log('  ok   ' + m); };
// 1. Loads and exposes the API, extracts readable text, skips nav/footer/hidden
let w = run('<body><nav>MENU</nav><article><h1>Title</h1><p>First sentence. Second one.</p><p hidden>SECRET</p><script>x</script></article><footer>FOOT</footer></body>');
const txt = w.__rrApi.root(w.document.querySelector('article'));
assert(/Title/.test(txt) && /First sentence/.test(txt)); assert(!/SECRET|MENU|FOOT/.test(txt)); ok('extracts article text, skips nav/footer/hidden');
// 2. keyup with undefined key must not throw (the IRCTC bug)
w.document.dispatchEvent(new w.KeyboardEvent('keyup', { bubbles: true })); w.document.dispatchEvent(new w.Event('keyup', { bubbles: true })); ok('keyup without key does not throw');
// 3. Loading twice is harmless
w.eval(code); ok('double injection is a no-op');
// 4. Orphaned script (no chrome.runtime.id) exits quietly
run('<body>hi</body>', { runtime: {} }); run('<body>hi</body>', {}); ok('orphaned context exits quietly');
// 5. Missing documentElement-safe: page with shadow content still works, and selectionchange doesn't throw
w.document.dispatchEvent(new w.Event('selectionchange')); w.document.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true })); ok('selectionchange/mouseup do not throw');
// 6. chrome API throwing synchronously (extension reloaded) does not break load
run('<body>x</body>', { runtime: { id: 'x', get onMessage() { throw new Error('Extension context invalidated.'); } }, storage: { get session() { throw new Error('Extension context invalidated.'); } } }); ok('invalidated context during load does not throw');
console.log(n + ' content-script checks passed');
