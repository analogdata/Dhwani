# Privacy Policy

*Dhwani. Last updated: 1 January 2027.*

Dhwani reads text aloud. It is designed so that the text you read stays on your device.

## What we collect

**Nothing.** The extension has no server, no account, no analytics, no advertising and no tracking. The developer receives no data from it.

## What the extension processes

| Data | What happens to it |
| --- | --- |
| Text you select, or the text of a page or PDF you ask it to read | Read by the extension only when you start reading. With the default Phonon voice it is turned into speech on your device and is never sent anywhere. It is not stored after reading |
| Your settings (voice, speed, floating button, sites where the button is hidden) | Saved with Chrome's extension storage. If you use Chrome Sync, Chrome may sync these settings across your devices |
| The list of available voices | Saved on your device |
| The downloaded voice model | Saved in your browser's cache on your device. You can remove it in the popup |
| PDF annotations | Saved on your device, in the extension's own browser storage, per PDF. They are included in a file only when you choose **Save annotated PDF**, which is saved on your device |

## Network requests

The extension contacts **Hugging Face** (`huggingface.co` and its file servers) to download the open-source voice model and the list of voices. These requests do not contain any text from your pages. Like any web request, they reveal your IP address to that service, which has its own privacy policy ([Hugging Face](https://huggingface.co/privacy)).

When you open a PDF in the reader from a web address, the reader fetches that PDF from its own address, as your browser would.

The extension makes no other network requests and loads no remote code.

## Browser voices (optional fallback)

If you choose the browser voice, or the extension switches to it (for non-English text, or if the model cannot download), the text is passed to the voices provided by your browser or operating system. Some of those voices may be online voices that send text to their provider. That is governed by the provider's policy, not by this extension. Use the Phonon voice to keep everything on your device.

## Permissions

The extension requests only the permissions it needs to read text aloud. Each is explained in the [README](README.md#permissions). The optional "all sites" permission is requested only if you turn on the floating button, and it is removed when you turn the button off.

## Sharing and selling

We do not sell, share or transfer user data to anyone, and we do not use it for advertising, credit or lending decisions, or any purpose unrelated to reading text aloud.

## Changes and contact

If this policy changes, the date above will change. Questions: open an issue on the project's GitHub page, or email rajathkumarks@gmail.com.
