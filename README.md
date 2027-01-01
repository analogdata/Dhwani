# Dhwani

**Hear any page or PDF read aloud by a neural voice that runs on your own computer.**
Free and open source. No account, no API key, no server receiving your text.

*Dhwani (ಧ್ವನಿ / ध्वनि) means "voice" or "sound" in Kannada and Hindi.*

Under the hood it uses an open model compiled to WebAssembly and run inside the browser: [Phonon 31m](https://huggingface.co/gradium/phonon-31m-en) text-to-speech by Gradium (English).

It also includes a PDF reader with highlighting, drawing and annotation tools.

- [What it does](#what-it-does)
- [The voice model (reading aloud)](#the-voice-model)
- [Install](#install)
- [Usage](#usage)
- [PDF reader and annotation tools](#pdf-reader-and-annotation-tools)
- [How it works](#how-it-works)
- [Privacy](#privacy)
- [Memory and performance](#memory-and-performance)
- [Permissions](#permissions)
- [Voice labels (Male / Female)](#voice-labels-male--female)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)
- [Development and testing](#development-and-testing)
- [Publishing to the Chrome Web Store](#publishing-to-the-chrome-web-store)
- [Licences](#licences)
- [Contributing](#contributing)

## What it does

| | |
| --- | --- |
| **Read selected text** | Select text, press `Alt+Shift+R`, right-click **Read aloud**, or use the popup |
| **Read a whole page** | Pulls the main article text (skips menus, footers and hidden parts) |
| **Follow along** | The sentence being read is highlighted and scrolled into view |
| **Skip, pause, stop** | Next or previous sentence, pause and resume, and a speed slider |
| **Many voices** | Phonon's English voices, grouped as **Female**, **Male** and **Other AI voices**, with a **Preview voice** button. Your choice is remembered |
| **Private by design** | After the one-time model download, your text never leaves your computer |
| **Browser voice fallback** | Uses your system voices for non-English text, or if the model can't download |
| **PDF reader** | Opens PDFs in a built-in viewer where the text is selectable and can be read aloud, with zoom, page navigation and a dark theme |
| **PDF annotation** | Highlight, underline, strike, pen, marker, arrows, shapes and text notes, with undo, clear all, and **Save annotated PDF** |
| **Optional floating button** | A small play / pause / stop control next to selected text. Off by default, and you can hide it per site |
| **Light on pages** | With the floating button off, nothing is injected into the pages you browse |

## The voice model

For **reading aloud**, Dhwani uses Phonon 31m, downloaded once and cached by the browser.

| | |
| --- | --- |
| **Model** | Phonon 31m (English), repo [`gradium/phonon-31m-en`](https://huggingface.co/gradium/phonon-31m-en) on Hugging Face |
| **Made by** | [Gradium](https://github.com/gradium-ai/xn-ptts) |
| **Size** | About 31 million parameters (the "31m"). The download is roughly 65 MB (approximate) |
| **Weights used** | 8-bit quantised (`q8`, GGUF format): the smaller, faster option |
| **Output** | Mono audio at 24 kHz, streamed in 80 ms frames, so playback starts after the first frame |
| **Language** | English only (this model). Other languages use your browser's own voices |
| **Runs on** | Your CPU, through WebAssembly (SIMD build; a multi-threaded build of up to 3 threads when Chrome allows it). It does not use WebGPU |
| **Runtime** | [`phonon-tts`](https://www.npmjs.com/package/phonon-tts) 0.8.5, the Phonon Rust runtime compiled to WebAssembly. It is bundled inside the extension |
| **Pinned version** | The runtime pins the model to a specific Hugging Face commit, so a cached file is never swapped for a changed one |
| **Voices** | A default voice comes with the model. More English voices come from the [`gradium/phonon-voices`](https://huggingface.co/gradium/phonon-voices) catalogue. Each is a small file, fetched the first time you pick it |
| **Where it is stored** | The browser's Cache API (cache name `phonon-tts-v1`). The popup has **Remove the downloaded voice model** to clear it |
| **Licence** | Model weights: Apache-2.0. Runtime: MIT OR Apache-2.0. Voices: see [Licences](#licences) |

**How speech is made:** the text is split into sentences. Each sentence is sent to Phonon, which returns audio frames as it generates them. The frames are scheduled on a Web Audio clock, a few seconds ahead of playback. That audio clock also drives the sentence highlight, so the highlight follows what you hear, including while paused.

**Why this model:** it is small enough to run in a browser, starts speaking within a second or two, sounds more natural than most built-in voices, and its weights are under a permissive licence. Bigger Phonon models exist, but the 40m ones are licensed CC BY-NC (non-commercial) and are not used here.

**What to expect:** it can mispronounce names, acronyms and technical terms. Numbers, dates and symbols are spoken by the runtime's built-in English rules. Speed is applied as playback rate, so large changes shift the pitch a little.


## Install

You need Chrome (or another Chromium browser) **119 or newer**, and Node.js 18+ to build.

```bash
git clone https://github.com/<your-username>/dhwani.git
cd dhwani
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**
2. Click **Load unpacked** and choose the generated `extension/` folder
3. Pin the extension icon

The first time you read something, the extension downloads the voice model from Hugging Face. You can also start the download from the popup, and a green tick shows once it is ready. After that it works offline.

## Usage

| Action | How |
| --- | --- |
| Read selection | `Alt+Shift+R`, right-click → **Read aloud**, or the popup button |
| Read the whole page | Popup → **Read this page**, or right-click the page → **Read this page aloud** (you can also set a shortcut at `chrome://extensions/shortcuts`) |
| Read a PDF | Popup → **Open a PDF in the reader…**, or press `Alt+Shift+R` on a PDF tab. For local files, pick them with **Open PDF…** in the reader menu (or allow file access for the extension at `chrome://extensions`) |
| Next / previous sentence | `Alt+Shift+N` for next, the popup buttons, or the floating button. Chrome allows only 4 default shortcuts per extension, so previous-sentence has none until you set one at `chrome://extensions/shortcuts` |
| Pause / resume | `Alt+Shift+P`, the popup, or the floating button |
| Stop | Popup **Stop**, the floating button, or `Alt+Shift+R` with nothing selected |
| Floating button | Popup → **Floating button next to selected text** (opt-in; there is a per-site hide switch) |
| Change voice | Popup → **Voice**, then **Preview voice** to compare |
| Change shortcuts | `chrome://extensions/shortcuts` |
| Text from a canvas or app that hides its text | Popup → **Paste text to read** |

## PDF reader and annotation tools

Chrome's own PDF viewer hides its text from extensions, so Dhwani includes a viewer built on [pdf.js](https://github.com/mozilla/pdf.js) where the text can be selected and read.

**Viewing:** dark toolbar, page counter (type a number to jump), zoom from 25% to 400% (the buttons, Ctrl/Cmd with the mouse wheel, or Ctrl/Cmd with `+`, `-` and `0` to reset), and fit to width.

**Reading:** the round play button reads your selection, or starts from the page you are on. The menu also has **Read from this page** and **Read whole PDF**. Previous, pause, stop and next controls sit beside it.

**Annotation tools** (the mouse pointer changes to the active tool, in the chosen colour):

| Tool | What it does |
| --- | --- |
| Select | Normal text selection (for reading) |
| Highlight, Underline, Strike | Select text to mark it |
| Pen | Freehand line with your chosen colour and thickness |
| Marker | Wide, see-through freehand stroke, like a highlighter pen |
| Arrow | Drag a straight arrow (hold Shift to snap the angle) |
| Free arrow | Draw any curve, with the arrowhead added at the end |
| Rectangle, Square, Ellipse, Circle | Outline shapes (hold Shift on Rectangle or Ellipse for equal sides) |
| Text | Click the page to type a note. The **Text size** slider (8 to 72) sets the size, even while typing |
| Eraser | Click an annotation to remove it |
| Undo, Redo, **Clear all** | Clear all asks first and can be undone |

Annotations are remembered per PDF in this browser. **Save annotated PDF** (in the menu) writes them into a copy you can download, using [pdf-lib](https://github.com/Hopding/pdf-lib).

## How it works

```
 reading:  selected text ──► service worker ──► offscreen document ──► Phonon (WASM worker)
                   (shortcuts, menu,    (audio + model)         │
                    state, fallback)                            ▼
                                                        24 kHz audio chunks ──► Web Audio

```

| File | Role |
| --- | --- |
| `src/background.js` | Service worker: shortcuts, context menu, reading the selection (`activeTab` + `scripting`), state, and the browser-voice fallback |
| `src/offscreen.js`, `src/engine.js` | An offscreen document that hosts the Phonon model and plays the audio. Synthesis streams in small chunks and stays a few seconds ahead of playback. The model unloads after 5 minutes idle |
| `src/popup.*` | The popup UI |
| `src/content.js` | Highlights the sentence being read, extracts page text, and shows the optional floating button. Injected only when you start reading (or registered after you opt in to the button) |
| `src/pdfreader.*` | The PDF viewer and annotation tools (pdf.js, copied to `extension/pdfjs/` by the build) |
| `src/pdfexport.js`, `src/arrow.js` | Writes annotations into a copy of the PDF (pdf-lib). Loaded only when you save |
| `src/voices.js`, `src/voice-genders.json` | Female / Male labels, with your own overrides, for example `{ "Zoey": "Female" }` |
| `src/chunker.js` | Sentence splitting and non-Latin detection |
| `build.mjs` | Bundles with esbuild and copies the `phonon-tts` runtime into `extension/phonon/` and pdf.js into `extension/pdfjs/` |

## Privacy

The short version: **the text you read and the words you speak are processed on your device and are not sent anywhere by this extension.** The full policy is in [PRIVACY.md](PRIVACY.md).

- The only network requests are to Hugging Face (`huggingface.co`), to download the Phonon voice model and voice list. They contain no text from your pages and no audio
- No analytics, no ads, no account, no remote code (the WebAssembly is bundled; the model file is data)
- Settings sync through your Chrome profile if you use Chrome Sync. Voice model, annotations and the voice list stay on your device
- **Browser voice fallback:** those voices come from your operating system or browser. Some can be online voices that send text to their provider, under that provider's policy. Choose the Phonon engine to keep everything local

## Memory and performance

With the floating button off (the default), the extension adds **nothing to the web pages you browse**. If you turn it on, a very small script (a few KB) runs in each page to show the button.

The model lives in a separate offscreen document owned by the extension, visible in Chrome's Task Manager (`Shift+Esc`). It unloads after 5 minutes without reading, which frees its memory, and the next read reloads it from the browser cache in a second or two. While loaded it uses noticeably more memory than a typical page, and it uses CPU threads while speaking. Exact numbers depend on your device and have not been measured yet. To reclaim disk space as well, use **Remove the downloaded voice model** in the popup.

In the PDF reader, pages are drawn only when near the screen and freed when far away, and canvas size is capped at high zoom.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab`, `scripting` | Read the selected text or page text from the current tab, only when you trigger a read |
| `contextMenus` | The **Read aloud** menu items |
| `storage` | Save your settings and the voice list |
| `offscreen` | Play audio and run the voice model outside the page |
| `tts` | The optional browser-voice fallback |
| Host access to `huggingface.co`, `*.huggingface.co`, `*.hf.co` | One-time download of the Phonon model and voices |
| Optional: access to all sites | Requested only if you turn on the floating button, so it can appear next to selected text. Removed when you turn it off |

The manifest also requests cross-origin isolation so Phonon can use several CPU threads. If Chrome does not grant it, it falls back to one thread (slower).

## Voice labels (Male / Female)

The label comes from the voice catalogue's gender field if it has one, then from its description, then from a first-name guess. Voices where none apply are listed under **Other AI voices**. Names can be wrong, so use **Preview voice** to check, and fix any mistake in `src/voice-genders.json`, then rebuild.

## Known limits

- **English only** for the neural voice. Other languages use your browser voice
- **Highlighting and page reading are best-effort.** Pages with unusual layouts (some web apps, text inside canvases) may be read in a different order or not highlighted
- Chrome blocks extensions on `chrome://` pages and the Chrome Web Store, so reading does not work there
- Chrome's own PDF viewer and canvas-based readers hide their text. For PDFs use the built-in reader. For canvas readers, paste the text into the popup
- Scanned PDFs (pictures of text) have no text to read. OCR is not included
- **Saved PDFs:** annotations on rotated pages are left out, and text notes use a basic Latin font, so other scripts show as `?`
- Annotations are stored in this browser, per PDF, until you save a copy. Clearing the extension's data removes them
- The first read needs internet to download the model. If it can't download, the extension falls back to the browser voice and shows a **Retry** button
- Reading aloud only. There is no speech-to-text in Dhwani
- Not yet widely tested. Please report bugs, especially around the model download, voice list and very large PDFs

## Troubleshooting

| Problem | What to try |
| --- | --- |
| Nothing happens when I press `Alt+Shift+R` | Another app or extension may own that shortcut. Check `chrome://extensions/shortcuts`. Chrome pages, the Web Store and other extensions' pages cannot be read |
| "No text selected" | Select the text first. For PDFs in Chrome's own viewer and for canvas-based readers, open the PDF in Dhwani's reader or paste the text into the popup |
| The first read is slow or stuck on "Loading" | The voice model (about 65 MB) is downloading. Watch the progress bar in the popup. If it fails, press **Retry voice model download**. The browser voice is used meanwhile |
| The voice model will not download | Check that `huggingface.co` is reachable (some work or school networks block it). It only needs to succeed once |
| I hear a robotic or different voice | The browser voice is in use: either it is selected under **Voice engine**, the text is mostly non-English, or the model could not download |
| Reading stops or the tab says the extension was reloaded | After you reload or update the extension, refresh pages that were already open |
| The floating button does not appear | Turn it on in the popup and accept the "all sites" prompt. It does not show on `chrome://` pages, the Web Store, or sites you hid it on |
| A local PDF will not open | Pick it with **Open PDF…** in the reader menu, or allow **Allow access to file URLs** for Dhwani at `chrome://extensions` |
| It uses a lot of memory | The voice model is held in memory for 5 minutes after the last read. Stop reading and wait, or use **Remove the downloaded voice model** to free disk space too |
| An error shows on `chrome://extensions` | Click **Errors**, then **Clear all**, reload the extension and reproduce it. Report the message and the page address in an issue |

**Removing your data:** uninstalling the extension deletes its settings, saved annotations and the cached voice model. To clear only the model, use **Remove the downloaded voice model** in the popup.

## Development and testing

```bash
npm install
npm run build     # bundles src/ into extension/ (load that folder unpacked)
npm test          # builds, then runs the release checks below
npm run package   # builds and zips extension/ into dhwani.zip for the Web Store
```

`npm test` needs no browser. It checks the manifest (shortcut limit, permissions, icons, version), that every page's scripts exist and no inline scripts slip past the CSP, that all scripts parse, that no stray files or wrong hosts are in the build, sentence splitting, non-Latin detection, voice labels, and the page script (text extraction, and that it survives odd pages and a reloaded extension) in a simulated page.

It cannot replace a run in Chrome. Before each release, follow the manual checklist in [docs/chrome-web-store.md](docs/chrome-web-store.md): first-run download, reading a selection and a page, pause/skip/stop, voices and preview, a PDF with annotations and **Save annotated PDF**, the floating button, the offline path and the browser-voice fallback.

| Path | What is there |
| --- | --- |
| `src/` | Extension source (see [How it works](#how-it-works)) |
| `extension/` | Build output. Load this folder in Chrome. Not committed (listed in `.gitignore`) |
| `tests/` | `check.mjs` (release checks) and `content.test.cjs` (page script) |
| `docs/` | Web Store submission guide |
| `PRIVACY.md` | Privacy policy, to be hosted at a public URL for the Web Store |

## Publishing to the Chrome Web Store

Build a release zip with `npm run package` (macOS or Linux; it creates `dhwani.zip`). Listing text, permission justifications and the submission checklist are in [docs/chrome-web-store.md](docs/chrome-web-store.md).

## Licences

- This project's code: [MIT](LICENSE)
- [`phonon-tts`](https://www.npmjs.com/package/phonon-tts) runtime: MIT OR Apache-2.0 (notices in `extension/phonon/THIRD_PARTY_LICENSES.md` after build)
- Phonon 31m model weights (downloaded at runtime): Apache-2.0
- Voices from the Phonon voice catalogue have their own terms. Check the [catalogue page](https://huggingface.co/gradium/phonon-voices) before redistributing audio you generate
- [pdf.js](https://github.com/mozilla/pdf.js): Apache-2.0 (licence copied to `extension/pdfjs/LICENSE` by the build)
- [pdf-lib](https://github.com/Hopding/pdf-lib): MIT (used only to save the annotated PDF)
- Do not switch to the Phonon 40m models for commercial use: they are CC BY-NC

## Contributing

Issues and pull requests are welcome. Run `npm test`, reload the extension at `chrome://extensions`, and describe what you tested in Chrome.

## Acknowledgements

Built on [Phonon](https://github.com/gradium-ai/xn-ptts) by Gradium, [pdf.js](https://github.com/mozilla/pdf.js) by Mozilla, and [pdf-lib](https://github.com/Hopding/pdf-lib) by Andrew Dillon.
