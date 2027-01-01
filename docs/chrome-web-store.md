# Chrome Web Store submission guide

Everything to paste into the developer dashboard, plus a checklist. The extension is named **Dhwani**.

## Before you start

1. Register at the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole). There is a one-time registration fee (US$5 at the time of writing). Turn on 2-step verification for the Google account
2. The name **Dhwani** is already set in `src/manifest.json`, `src/popup.html`, `src/pdfreader.html`, `package.json`, `README.md` and `PRIVACY.md`. Search the Web Store, GitHub and trademarks for the name before you submit. Do not put "Phonon" or "Gradium" in the name
3. Publish `PRIVACY.md` at a public URL (for example the file on your GitHub repo) and fill in your contact email in it
4. Run `npm install && npm run package`. This creates `dhwani.zip` from the `extension/` folder. Upload that zip
5. Test the zip's contents by loading the `extension/` folder unpacked on a clean Chrome profile: first-run download, a read, a PDF, Save annotated PDF, the offline path (turn Wi-Fi off after the first read), the floating button on and off, and the browser-voice fallback

## Store listing

**Category:** Accessibility (or Productivity)

**Summary (max 132 characters):**
> Read pages and PDFs aloud with an on-device AI voice. Free, private.

**Detailed description:**

> Dhwani (ಧ್ವನಿ) means "voice". It reads text aloud with a natural-sounding neural voice that runs on your own computer.
>
> • Private: after a one-time voice download, your text never leaves your device. No account, no tracking, no ads
> • Read a selection (Alt+Shift+R), a whole article, or a PDF
> • Follow along: the sentence being read is highlighted
> • Many voices, labelled Female and Male, with a preview button. Your choice is remembered
> • Pause, skip sentences, change speed
> • Built-in PDF reader with zoom, highlighting, underline, pen, marker, arrows, shapes and text notes, and saving an annotated copy
> • Optional floating play button next to your selection
>
> The voice is Phonon 31m, an open-source model (Apache-2.0) from Gradium, downloaded once from Hugging Face (about 65 MB) and cached by your browser. Reading aloud is English only; other languages use your browser's voices.
>
> Open source: https://github.com/analogdata/Dhwani

**Single purpose (required field):**
> Read selected text, web pages and PDFs aloud using an on-device voice model.

## Permission justifications

| Permission | Justification to paste |
| --- | --- |
| `activeTab` | Reads the text the user has selected on the current tab, only when the user starts reading |
| `scripting` | Injects a small script into the current tab, on user action, to read the selected or main page text and highlight the sentence being read |
| `contextMenus` | Adds "Read aloud" and "Read this page aloud" to the right-click menu |
| `storage` | Saves the user's settings (voice, speed, options) and the list of voices |
| `offscreen` | Runs the voice model in an offscreen document and plays the audio for reading aloud, because a service worker can do neither |
| `tts` | Optional fallback to the browser's own voices for non-English text, or if the model cannot download |
| Host permission `huggingface.co`, `*.huggingface.co`, `*.hf.co` | One-time download of the open-source voice model and voice list. No user text is sent |
| Optional host permission `<all_urls>` | Requested only when the user turns on the floating play button, so it can appear next to selected text on any site. The user can turn it off, which removes it |

## Remote code

Answer **No, the extension does not use remote code.** The WebAssembly speech engine and all scripts are bundled in the package. The downloaded voice model is a data file (weights), not executable code. If the review asks, say exactly that.

## Privacy practices tab

- **Data handled:** "Website content" (the text the user selects, processed on the device only). Check the dashboard's current category wording and tick only what applies
- Certify: data is not sold to third parties, not used for unrelated purposes, and not used for creditworthiness or lending
- **Privacy policy URL:** the public URL of `PRIVACY.md`

## Images you need to create

- **Icon:** 128 x 128 (already in `src/icons/128.png`)
- **Screenshots:** 1 to 5, at 1280 x 800 (or 640 x 400). Suggested: (1) reading an article with the highlight, (2) the popup with the voice list, (3) the PDF reader with annotations, (4) the floating button, (5) the green "Voice model downloaded" tick
- **Small promo tile:** 440 x 280 (shown in listings)
- Marquee tile 1400 x 560 is optional

## Review notes (optional box)

> The extension downloads a text-to-speech model (about 65 MB) from huggingface.co on first use and caches it. To test: install, open any article, select a paragraph and press Alt+Shift+R. The first read downloads the model (progress shown in the popup). The PDF reader opens from the popup's "Open a PDF in the reader…" button, or by pressing Alt+Shift+R on a PDF tab.

## Things reviewers commonly check

- The description matches what the extension does, with no keyword stuffing, and the name is not misleading. Do not use "Phonon" or "Gradium" in the name (they belong to Gradium)
- Permissions are all justified and used. Remove any that are not
- The privacy policy matches the data form. Keep them in step if you change either
- After publishing, each update needs a higher `version` in `manifest.json`
