const PREFS_KEY = "epub_reader_prefs";

export function loadDoneMap(bookName) {
  try {
    return JSON.parse(localStorage.getItem(`epub_done_${bookName}`) || "{}");
  } catch {
    return {};
  }
}

export function saveDoneMap(bookName, doneMap) {
  try {
    localStorage.setItem(`epub_done_${bookName}`, JSON.stringify(doneMap));
  } catch {}
}

// BARU: Simpan & muat daftar pengecualian non-cerita (null jika buku baru dibuka)
export function loadExcludedMap(bookName) {
  try {
    const raw = localStorage.getItem(`epub_excl_${bookName}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveExcludedMap(bookName, excludedMap) {
  try {
    localStorage.setItem(`epub_excl_${bookName}`, JSON.stringify(excludedMap));
  } catch {}
}

// BARU: Ingat posisi bab terakhir yang dibuka per buku (cek raw === null agar 0 valid)
export function loadLastChapter(bookName) {
  try {
    const raw = localStorage.getItem(`epub_last_${bookName}`);
    if (raw === null) return -1;
    const val = Number(raw);
    return Number.isInteger(val) && val >= 0 ? val : -1;
  } catch {
    return -1;
  }
}

export function saveLastChapter(bookName, index) {
  try {
    localStorage.setItem(`epub_last_${bookName}`, String(index));
  } catch {}
}

export function loadPreferences() {
  const defaults = {
    stripFurigana: true,
    skipExcluded: true,
    includeTitleCopy: false,
    viewMode: "full",
    fontSize: "16",
    fontFamily: "sans",
    readerTheme: "slate",
    chapterTemplate: "Chapter {n}",
    startNumber: 1,
    zeroPad: 0,
    includeHeaderZip: true
  };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}
