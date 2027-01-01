// Splits text into speakable chunks. The first chunk is a single sentence so audio starts fast;
// later chunks are merged up to `max` characters for smoother prosody. Very long sentences are
// cut at commas/spaces to keep each synthesis call short.
export function chunkText(raw, { max = 260, merge = true } = {}) {
  // Line breaks (block boundaries) always end a sentence; other whitespace is collapsed.
  const lines = String(raw).split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const seg = new Intl.Segmenter('en', { granularity: 'sentence' });
  const parts = [];
  for (const line of lines) {
    for (const sent of [...seg.segment(line)].map((s) => s.segment.trim()).filter(Boolean)) {
      let rest = sent;
      while (rest.length > max) {
        let cut = Math.max(rest.lastIndexOf(', ', max), rest.lastIndexOf('; ', max), rest.lastIndexOf(': ', max));
        if (cut < max * 0.4) cut = rest.lastIndexOf(' ', max);
        if (cut <= 0) cut = max;
        parts.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(cut + 1).trim();
      }
      if (rest) parts.push(rest);
    }
  }
  if (!merge) return parts;
  const out = [];
  let cur = '';
  for (const p of parts) {
    if (!cur) cur = p;
    else if (out.length > 0 && (cur + ' ' + p).length <= max) cur += ' ' + p;
    else { out.push(cur); cur = p; }
  }
  if (cur) out.push(cur);
  return out;
}

// The Phonon 31m model here is English. For text that is mostly another script, use the browser voice.
export function looksNonLatin(text) {
  const letters = text.match(/\p{L}/gu) || [];
  if (!letters.length) return false;
  const nonLatin = letters.filter((c) => !/\p{Script=Latin}/u.test(c)).length;
  return nonLatin / letters.length > 0.3;
}
