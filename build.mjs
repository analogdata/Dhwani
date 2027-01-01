import { build } from 'esbuild';
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
const cpSync = (a, b) => writeFileSync(b, readFileSync(a));
import path from 'node:path';

mkdirSync('extension/icons', { recursive: true });

await build({
  entryPoints: { background: 'src/background.js', offscreen: 'src/offscreen.js', popup: 'src/popup.js', pdfreader: 'src/pdfreader.js', pdfexport: 'src/pdfexport.js' },
  outdir: 'extension', bundle: true, format: 'esm', platform: 'browser', target: 'chrome116',
  minify: true, legalComments: 'none', logLevel: 'info',
  define: { 'process.env.NODE_ENV': '"production"' }
});

await build({
  entryPoints: { content: 'src/content.js' }, outdir: 'extension', bundle: true, format: 'iife', platform: 'browser', target: 'chrome116',
  minify: true, legalComments: 'none', logLevel: 'info'
});

for (const f of ['manifest.json', 'offscreen.html', 'popup.html', 'popup.css', 'pdfreader.html', 'pdfreader.css']) cpSync(path.join('src', f), path.join('extension', f));
for (const f of readdirSync('src/icons')) cpSync('src/icons/' + f, 'extension/icons/' + f);

// phonon-tts runtime (JS + WebAssembly) ships inside the extension: MV3 forbids remote code.
// The model weights are NOT bundled; the package downloads them once from Hugging Face and caches them.
const pkg = 'node_modules/phonon-tts';
const skip = new Set(['README.md', 'package.json', 'index.d.ts']);
const walk = (rel = '') => {
  mkdirSync(path.join('extension/phonon', rel), { recursive: true });
  for (const e of readdirSync(path.join(pkg, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) walk(r);
    else if (!skip.has(e.name) && !e.name.endsWith('.d.ts')) cpSync(path.join(pkg, r), path.join('extension/phonon', r));
  }
};
walk();
console.log('Built -> extension/');

// pdf.js (Apache-2.0): the PDF viewer page. Copied unbundled so its worker can load from the extension.
mkdirSync('extension/pdfjs', { recursive: true });
for (const [from, to] of [['build/pdf.min.mjs', 'pdf.min.mjs'], ['build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'], ['web/pdf_viewer.css', 'pdf_viewer.css'], ['LICENSE', 'LICENSE']]) {
  cpSync(path.join('node_modules/pdfjs-dist', from), path.join('extension/pdfjs', to));
}

