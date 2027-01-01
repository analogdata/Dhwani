// Release checks: node tests/check.mjs  (or: npm test). Builds first, then checks the built extension/.
// No browser needed. It cannot replace a real run in Chrome; see the manual checklist in docs/chrome-web-store.md.
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
process.chdir(root);
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e.message || e).split('\n')[0]); } };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

execSync('node build.mjs', { stdio: 'ignore' });
const man = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

console.log('Manifest');
t('manifest_version 3 and version matches package.json', () => { assert.equal(man.manifest_version, 3); assert.equal(man.version, pkg.version); });
t('at most 4 default shortcuts (Chrome limit)', () => assert.ok(Object.values(man.commands).filter((c) => c.suggested_key).length <= 4));
t('every default shortcut is Alt+Shift+<letter> and unique', () => { const k = Object.values(man.commands).map((c) => c.suggested_key?.default).filter(Boolean); assert.equal(new Set(k).size, k.length); k.forEach((x) => assert.match(x, /^Alt\+Shift\+[A-Z]$/)); });
t('name <= 75 chars, description <= 132 chars', () => { assert.ok(man.name.length <= 75); assert.ok(man.description.length <= 132, man.description.length + ' chars'); });
t('only expected permissions', () => assert.deepEqual([...man.permissions].sort(), ['activeTab', 'contextMenus', 'offscreen', 'scripting', 'storage', 'tts']));
t('host permissions are Hugging Face only; all-sites is optional', () => { assert.ok(man.host_permissions.every((h) => /huggingface\.co|hf\.co/.test(h))); assert.deepEqual(man.optional_host_permissions, ['<all_urls>']); });
t('CSP has no remote script sources and no unsafe-eval', () => { const c = man.content_security_policy.extension_pages; assert.ok(!/https?:/.test(c)); assert.ok(!/'unsafe-eval'/.test(c)); });
t('all icons exist', () => { for (const p of Object.values(man.icons)) assert.ok(existsSync('extension/' + p), p); });
t('service worker exists', () => assert.ok(existsSync('extension/' + man.background.service_worker)));

console.log('Built files');
const files = walk('extension');
t('every local script/stylesheet referenced by the HTML pages exists', () => {
  for (const f of files.filter((f) => f.endsWith('.html'))) {
    const h = readFileSync(f, 'utf8');
    for (const m of h.matchAll(/(?:src|href)="([^"#?]+)"/g)) { if (/^(https?:|data:)/.test(m[1])) continue; assert.ok(existsSync(join(dirname(f), m[1])), f + ' -> ' + m[1]); }
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>[^<]/.test(h), f + ' has an inline script (blocked by CSP)');
    assert.ok(!/ on[a-z]+="/.test(h), f + ' has an inline event handler (blocked by CSP)');
  }
});
t('WebAssembly runtime files are bundled', () => { assert.ok(files.some((f) => /phonon\/wasm\/.*\.wasm$/.test(f))); assert.ok(files.some((f) => /pdf\.worker\.min\.mjs$/.test(f))); });
t('no stray dev files in extension/ (maps, tests, .DS_Store)', () => assert.deepEqual(files.filter((f) => /\.map$|\.DS_Store$|test/i.test(f)), []));
t('extension/ size is sane (< 30 MB; it holds 4 WebAssembly builds, about 24 MB, which zip to about 7 MB)', () => { const n = files.reduce((a, f) => a + statSync(f).size, 0); assert.ok(n < 30e6, (n / 1e6).toFixed(1) + ' MB'); });
t('every extension .js file parses', () => { for (const f of files.filter((f) => /\.m?js$/.test(f) && !/phonon\/|pdfjs\//.test(f))) execSync(`node --input-type=module --check < "${f}"`, { stdio: 'pipe' }); });
t('dictation is fully gone from the build', () => assert.deepEqual(files.filter((f) => /asr|tinyasr|mic\.|dictat/i.test(f)), []));
t('no leftover dictation wording in docs or UI', () => {
  for (const f of ['README.md', 'PRIVACY.md', 'docs/chrome-web-store.md', 'extension/popup.html', 'extension/manifest.json']) assert.ok(!/dictat|tinyasr|microphone|raw\.githubusercontent/i.test(readFileSync(f, 'utf8')), f);
});
t('no network calls to hosts other than Hugging Face in our own code', () => {
  for (const f of ['background', 'popup', 'offscreen', 'content', 'pdfreader', 'pdfexport'].map((n) => `extension/${n}.js`)) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/https?:\/\/[a-z0-9.-]+/gi)) assert.ok(/huggingface\.co|hf\.co|w3\.org|mozilla\.github|github\.com|localhost/.test(m[0]) || /pdfjs|pdf-lib/.test(f) , f + ' mentions ' + m[0]);
  }
});

console.log('Logic');
const tmp = mkdtempSync(join(tmpdir(), 'dhwani-'));
for (const n of ['chunker', 'voices']) buildSync({ entryPoints: [`src/${n}.js`], bundle: true, format: 'esm', outfile: `${tmp}/${n}.mjs`, logLevel: 'silent' });
const { chunkText, looksNonLatin } = await import(`${tmp}/chunker.mjs`);
const { genderOf } = await import(`${tmp}/voices.mjs`);
t('chunker: first chunk is one sentence', () => assert.equal(chunkText('Hello there. How are you? Fine, thanks.')[0], 'Hello there.'));
t('chunker: no chunk exceeds max and nothing is lost', () => {
  const txt = ('This is a fairly long sentence, with commas, and more words to force cutting. ').repeat(30);
  const out = chunkText(txt, { max: 200 }); out.forEach((c) => assert.ok(c.length <= 200, c.length));
  assert.equal(out.join(' ').replace(/\s+/g, ' '), txt.replace(/\s+/g, ' ').trim());
});
t('chunker: line breaks end a sentence, blank input gives []', () => { assert.deepEqual(chunkText('Title\nBody text here.', { merge: false }), ['Title', 'Body text here.']); assert.deepEqual(chunkText('  \n '), []); });
t('chunker: a 1 MB string finishes quickly', () => { const s = Date.now(); chunkText('Word '.repeat(200000)); assert.ok(Date.now() - s < 3000); });
t('non-Latin detection: Kannada/Hindi -> browser voice, English stays on Phonon', () => { assert.equal(looksNonLatin('ನಮಸ್ಕಾರ ಹೇಗಿದ್ದೀರಿ'), true); assert.equal(looksNonLatin('नमस्ते आप कैसे हैं'), true); assert.equal(looksNonLatin('Hello, world 123'), false); assert.equal(looksNonLatin('Mostly English with one word: नमस्ते'), false); assert.equal(looksNonLatin(''), false); });
t('voice gender: names, catalogue field, description, overrides', () => {
  assert.equal(genderOf('Zoey'), 'Female'); assert.equal(genderOf('Oliver'), 'Male'); assert.equal(genderOf('Xq'), '');
  assert.equal(genderOf('Xq', { gender: 'female' }), 'Female'); assert.equal(genderOf('Xq', { description: 'a calm male narrator' }), 'Male');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
