export function extractCleanText(htmlStr, { stripFurigana = true } = {}) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlStr, "text/html");
  const body = doc.body;
  if (!body) return "";

  // GANTI: Tambah pembersihan noscript
  body.querySelectorAll("script, style, noscript, svg").forEach((el) => el.remove());

  if (stripFurigana) {
    body.querySelectorAll("rt, rp").forEach((el) => el.remove());
  }

  const blockTags = ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "tr"];
  blockTags.forEach((tag) => {
    body.querySelectorAll(tag).forEach((el) => {
      el.appendChild(doc.createTextNode("\n\n"));
    });
  });

  body.querySelectorAll("br").forEach((br) => {
    br.replaceWith(doc.createTextNode("\n"));
  });

  let text = body.textContent || "";
  // BARU: Normalisasi non-breaking space (\u00a0) sebelum perapian baris
  text = text.replace(/\u00a0/g, " ");
  text = text.replace(/\r\n/g, "\n");
  text = text.replace(/[ \t]+\n/g, "\n");
  text = text.replace(/\n[ \t]+/g, "\n");
  text = text.replace(/\n{3,}/g, "\n\n");
  return text.trim();
}

export function splitIntoChunks(text, maxLen) {
  const safeLimit = Math.max(200, Number(maxLen) || 2000);
  const paragraphs = text.split("\n\n");
  const chunks = [];
  let current = "";

  // BARU: Pecah paragraf tunggal yang panjangnya melebihi safeLimit
  const expandParagraph = (paragraph) => {
    const parts = [];
    let remaining = paragraph.trim();
    while (remaining.length > safeLimit) {
      let cut = remaining.lastIndexOf("\n", safeLimit);
      if (cut < safeLimit * 0.4) cut = remaining.lastIndexOf(". ", safeLimit);
      if (cut < safeLimit * 0.4) cut = remaining.lastIndexOf("。", safeLimit);
      if (cut < safeLimit * 0.4) cut = remaining.lastIndexOf("! ", safeLimit);
      if (cut < safeLimit * 0.4) cut = remaining.lastIndexOf("? ", safeLimit);
      if (cut < safeLimit * 0.4) cut = remaining.lastIndexOf(" ", safeLimit);
      const splitAt = cut <= 0 ? safeLimit : cut + 1;
      parts.push(remaining.slice(0, splitAt).trim());
      remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) parts.push(remaining);
    return parts;
  };

  for (const rawP of paragraphs) {
    const items = rawP.length > safeLimit ? expandParagraph(rawP) : [rawP];
    for (const p of items) {
      if (current && current.length + p.length + 2 > safeLimit) {
        chunks.push(current.trim());
        current = p;
      } else {
        current = current ? `${current}\n\n${p}` : p;
      }
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export function countTextStats(text) {
  const raw = text || "";
  const chars = raw.length;
  const trimmed = raw.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const paragraphs = trimmed ? trimmed.split(/\n{2,}/).filter(Boolean).length : 0;
  const minutes = words > 0 ? Math.max(1, Math.round(words / 220)) : 0;
  return { chars, words, paragraphs, minutes };
}

// GANTI: Kembalikan true/false & cegah lompatan fokus/scroll di mobile
export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// BARU: Pembersih nama file untuk unduhan .txt & ZIP Madara
export function sanitizeFilename(name) {
  return String(name || "chapter")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 120) || "chapter";
}

// BARU: Formatter label/header chapter berdasarkan template pengguna
export function formatChapterLabel(template, number, zeroPad = 0, originalTitle = "") {
  const numVal = Number.isFinite(number) ? number : 1;
  const numStr = zeroPad > 0 ? String(numVal).padStart(zeroPad, "0") : String(numVal);
  const tpl = String(template || "Chapter {n}").trim() || "Chapter {n}";
  return tpl
    .replace(/\{n\}/gi, numStr)
    .replace(/\{title\}/gi, String(originalTitle || "").trim())
    .trim() || `Chapter ${numStr}`;
}
