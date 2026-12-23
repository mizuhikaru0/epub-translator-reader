import { parseEpubFile, readChapterHtml } from "./epubParser.js";
import {
  extractCleanText,
  countTextStats,
  copyToClipboard,
  sanitizeFilename,
  formatChapterLabel
} from "./textCleaner.js";
import {
  loadDoneMap,
  saveDoneMap,
  loadExcludedMap,
  saveExcludedMap,
  loadLastChapter,
  saveLastChapter,
  loadPreferences,
  savePreferences
} from "./storage.js";
import { createUI } from "./ui.js";

const elements = {
  toggleTocBtn: document.getElementById("toggleTocBtn"),
  closeTocBtn: document.getElementById("closeTocBtn"),
  tocBackdrop: document.getElementById("tocBackdrop"),
  sidebar: document.getElementById("sidebar"),
  fileInput: document.getElementById("fileInput"),
  bookTitle: document.getElementById("bookTitle"),
  progressText: document.getElementById("progressText"),
  searchToc: document.getElementById("searchToc"),
  tocFilterRow: document.getElementById("tocFilterRow"),
  minCharInput: document.getElementById("minCharInput"),
  applyMinCharBtn: document.getElementById("applyMinCharBtn"),
  chapterTemplate: document.getElementById("chapterTemplate"),
  startNumber: document.getElementById("startNumber"),
  zeroPad: document.getElementById("zeroPad"),
  includeHeaderZip: document.getElementById("includeHeaderZip"),
  zipFilenamePreview: document.getElementById("zipFilenamePreview"),
  copyAllActiveBtn: document.getElementById("copyAllActiveBtn"),
  tocList: document.getElementById("tocList"),
  readerBox: document.getElementById("readerBox"),
  contentWrap: document.getElementById("contentWrap"),
  readingProgressBar: document.getElementById("readingProgressBar"),
  scrollTopBtn: document.getElementById("scrollTopBtn"),
  prevBtn: document.getElementById("prevBtn"),
  nextBtn: document.getElementById("nextBtn"),
  copyAllBtn: document.getElementById("copyAllBtn"),
  exportZipBtn: document.getElementById("exportZipBtn"),
  stripFurigana: document.getElementById("stripFurigana"),
  skipExcluded: document.getElementById("skipExcluded"),
  includeTitleCopy: document.getElementById("includeTitleCopy"),
  viewMode: document.getElementById("viewMode"),
  fontSize: document.getElementById("fontSize"),
  fontFamily: document.getElementById("fontFamily"),
  readerTheme: document.getElementById("readerTheme"),
  findInChapter: document.getElementById("findInChapter"),
  findCount: document.getElementById("findCount"),
  findPrevBtn: document.getElementById("findPrevBtn"),
  findNextBtn: document.getElementById("findNextBtn"),
  stats: document.getElementById("stats"),
  toast: document.getElementById("toast")
};

const ui = createUI(elements);

const state = {
  zip: null,
  bookName: "",
  bookTitle: "",
  chapters: [],
  currentIndex: -1,
  doneMap: {},
  excludedMap: {},
  editedMap: {},
  tocFilter: "all",
  openToken: 0,
  originalPlainText: "",
  currentPlainText: "",
  isEditing: false,
  isExporting: false,
  searchHits: [],
  activeHitIndex: -1,
  prefs: loadPreferences()
};

function applyPreferencesToControls() {
  elements.stripFurigana.checked = state.prefs.stripFurigana;
  elements.skipExcluded.checked = state.prefs.skipExcluded;
  elements.includeTitleCopy.checked = state.prefs.includeTitleCopy;
  elements.viewMode.value = state.prefs.viewMode;
  elements.fontSize.value = state.prefs.fontSize;
  elements.fontFamily.value = state.prefs.fontFamily;
  elements.readerTheme.value = state.prefs.readerTheme;
  elements.chapterTemplate.value = state.prefs.chapterTemplate;
  elements.startNumber.value = state.prefs.startNumber;
  elements.zeroPad.value = state.prefs.zeroPad;
  elements.includeHeaderZip.checked = state.prefs.includeHeaderZip;
}

// BARU: Sumber data tunggal untuk semua bab aktif (progress, copy all, export ZIP)
function getActiveChapters() {
  return state.chapters.filter((ch) => !state.excludedMap[ch.path]);
}

function getExportOptions() {
  const parsedStart = parseInt(elements.startNumber.value, 10);
  const parsedPad = parseInt(elements.zeroPad.value, 10);
  return {
    template: elements.chapterTemplate.value.trim() || "Chapter {n}",
    startNumber: Number.isFinite(parsedStart) && parsedStart >= 0 ? parsedStart : 1,
    zeroPad: Number.isFinite(parsedPad) && parsedPad >= 0 ? Math.min(parsedPad, 5) : 0,
    includeHeader: elements.includeHeaderZip.checked
  };
}

function updateZipPreview() {
  const active = getActiveChapters();
  const opts = getExportOptions();
  const sampleTitle = active[0]?.title || "Prologue";
  const sampleLabel = formatChapterLabel(opts.template, opts.startNumber, opts.zeroPad, sampleTitle);
  const sampleFile = `${sanitizeFilename(sampleLabel)}.txt`;
  elements.zipFilenamePreview.textContent = `Aktif: ${active.length} bab · Contoh: ${sampleFile}`;
}

function findAdjacentIndex(delta) {
  let idx = state.currentIndex + delta;
  while (idx >= 0 && idx < state.chapters.length) {
    if (!state.prefs.skipExcluded || !state.excludedMap[state.chapters[idx].path]) {
      return idx;
    }
    idx += delta;
  }
  return -1;
}

function syncNavAndPreview() {
  const activeCount = getActiveChapters().length;
  ui.updateNavButtons(
    state.currentIndex,
    state.chapters.length,
    findAdjacentIndex(-1) >= 0,
    findAdjacentIndex(1) >= 0,
    activeCount
  );
  updateZipPreview();
}

function getCopyPayload() {
  const ch = state.chapters[state.currentIndex];
  if (!ch) return "";
  return state.prefs.includeTitleCopy
    ? `${ch.title}\n\n${state.currentPlainText}`
    : state.currentPlainText;
}

function toggleExcludePath(path, shouldExclude) {
  if (shouldExclude) state.excludedMap[path] = true;
  else delete state.excludedMap[path];
  saveExcludedMap(state.bookName, state.excludedMap);
  syncNavAndPreview();
  updateTocView();
  updateChapterView();
}

function setTocDrawerOpen(open) {
  elements.sidebar.classList.toggle("open", open);
  elements.tocBackdrop.classList.toggle("show", open);
}

function updateTocView() {
  ui.renderToc({
    chapters: state.chapters,
    currentIndex: state.currentIndex,
    doneMap: state.doneMap,
    excludedMap: state.excludedMap,
    tocFilter: state.tocFilter,
    filterText: elements.searchToc.value,
    onSelect: (index) => {
      openChapter(index);
      if (window.innerWidth <= 768) setTocDrawerOpen(false);
    },
    onToggleDone: (path, isDone) => {
      state.doneMap[path] = isDone;
      saveDoneMap(state.bookName, state.doneMap);
      updateTocView();
    },
    onToggleExclude: (path, shouldExclude) => toggleExcludePath(path, shouldExclude)
  });
}

function highlightActiveHit(shouldScroll) {
  state.searchHits.forEach((el, idx) => {
    el.classList.toggle("active-hit", idx === state.activeHitIndex);
  });
  ui.updateFindStatus(state.activeHitIndex, state.searchHits.length);
  if (shouldScroll && state.activeHitIndex >= 0 && state.searchHits[state.activeHitIndex]) {
    state.searchHits[state.activeHitIndex].scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function jumpToHit(delta) {
  if (!state.searchHits.length) return;
  state.activeHitIndex = (state.activeHitIndex + delta + state.searchHits.length) % state.searchHits.length;
  highlightActiveHit(true);
}

function updateChapterView() {
  if (state.currentIndex < 0) return;
  const chapter = state.chapters[state.currentIndex];
  const hits = ui.renderChapterContent({
    chapter,
    plainText: state.currentPlainText,
    originalPlainText: state.originalPlainText,
    viewMode: state.prefs.viewMode,
    fontSize: state.prefs.fontSize,
    fontFamily: state.prefs.fontFamily,
    readerTheme: state.prefs.readerTheme,
    isExcluded: !!state.excludedMap[chapter.path],
    isEdited: state.editedMap[chapter.path] !== undefined,
    isEditing: state.isEditing,
    searchQuery: elements.findInChapter.value,
    onCopyChunk: async (chunk, msg) => {
      const ok = await copyToClipboard(chunk);
      ui.showToast(ok ? msg : "Gagal menyalin teks!");
    },
    onCopyChapter: async () => {
      const ok = await copyToClipboard(getCopyPayload());
      ui.showToast(ok ? "Seluruh bab berhasil disalin!" : "Gagal menyalin teks!");
    },
    onDownloadChapter: () => handleDownloadChapter(chapter),
    onToggleExcludeCurrent: (path, shouldExclude) => toggleExcludePath(path, shouldExclude),
    onStartEdit: () => {
      state.isEditing = true;
      updateChapterView();
    },
    onSaveEdit: (newText) => {
      if (newText === state.originalPlainText) {
        delete state.editedMap[chapter.path];
      } else {
        state.editedMap[chapter.path] = newText;
      }
      state.currentPlainText = newText;
      state.isEditing = false;
      ui.updateStats(countTextStats(state.currentPlainText));
      updateChapterView();
      ui.showToast("Perubahan teks bab disimpan!");
    },
    onCancelEdit: () => {
      state.isEditing = false;
      updateChapterView();
    }
  });

  state.searchHits = hits;
  state.activeHitIndex = hits.length > 0 ? 0 : -1;
  highlightActiveHit(false);
}

function handleDownloadChapter(chapter) {
  const payload = getCopyPayload();
  const blob = new Blob([payload], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sanitizeFilename(chapter.title)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getChapterBodyText(chapter) {
  if (state.editedMap[chapter.path] !== undefined) {
    return state.editedMap[chapter.path];
  }
  const html = await readChapterHtml(state.zip, chapter.path);
  if (!html) return "";
  return extractCleanText(html, { stripFurigana: state.prefs.stripFurigana });
}

// BARU: Export semua bab aktif ke ZIP siap unggah Madara WordPress
async function handleExportZip() {
  if (state.isExporting) return;
  const active = getActiveChapters();
  if (active.length === 0) {
    ui.showToast("Minimal pilih 1 bab aktif untuk diekspor.");
    return;
  }
  if (typeof JSZip === "undefined") {
    alert("Library JSZip gagal dimuat. Periksa koneksi internet.");
    return;
  }

  state.isExporting = true;
  const originalText = elements.exportZipBtn.textContent;
  elements.exportZipBtn.disabled = true;

  try {
    const outZip = new JSZip();
    const opts = getExportOptions();
    const usedNames = new Set();

    for (let i = 0; i < active.length; i++) {
      const ch = active[i];
      elements.exportZipBtn.textContent = `⏳ ${i + 1}/${active.length}...`;

      const label = formatChapterLabel(opts.template, opts.startNumber + i, opts.zeroPad, ch.title);
      const baseName = sanitizeFilename(label);
      let fileName = `${baseName}.txt`;
      let dup = 2;
      while (usedNames.has(fileName.toLowerCase())) {
        fileName = `${baseName} (${dup++}).txt`;
      }
      usedNames.add(fileName.toLowerCase());

      const bodyText = await getChapterBodyText(ch);
      const content = opts.includeHeader
        ? (bodyText ? `${label}\n\n${bodyText}` : label)
        : bodyText;

      outZip.file(fileName, content);
    }

    const blob = await outZip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sanitizeFilename(state.bookTitle || state.bookName)}_madara.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ui.showToast(`Export selesai: ${active.length} bab masuk ZIP!`);
  } catch (err) {
    alert(`Gagal membuat ZIP: ${err.message}`);
    console.error(err);
  } finally {
    state.isExporting = false;
    elements.exportZipBtn.textContent = originalText;
    syncNavAndPreview();
  }
}

async function handleCopyAllActive() {
  const active = getActiveChapters();
  if (active.length === 0) {
    ui.showToast("Tidak ada bab aktif untuk disalin.");
    return;
  }

  const originalText = elements.copyAllActiveBtn.textContent;
  elements.copyAllActiveBtn.disabled = true;
  elements.copyAllActiveBtn.textContent = "⏳ Mengumpulkan...";

  try {
    const opts = getExportOptions();
    const parts = [];
    for (let i = 0; i < active.length; i++) {
      const ch = active[i];
      const label = formatChapterLabel(opts.template, opts.startNumber + i, opts.zeroPad, ch.title);
      const bodyText = await getChapterBodyText(ch);
      parts.push(opts.includeHeader ? `${label}\n\n${bodyText}` : bodyText);
    }
    const ok = await copyToClipboard(parts.join("\n\n---\n\n"));
    ui.showToast(ok ? `${active.length} bab aktif disalin!` : "Gagal menyalin teks!");
  } finally {
    elements.copyAllActiveBtn.textContent = originalText;
    syncNavAndPreview();
  }
}

async function openChapter(index) {
  if (index < 0 || index >= state.chapters.length) return;
  const token = ++state.openToken;
  state.currentIndex = index;
  state.isEditing = false;

  const chapter = state.chapters[index];
  const html = await readChapterHtml(state.zip, chapter.path);

  // BARU: Cegah hasil baca lama menimpa bab yang lebih baru diklik
  if (token !== state.openToken) return;

  if (!html) {
    state.originalPlainText = "";
    state.currentPlainText = "";
    elements.readerBox.innerHTML = "<p>Gagal memuat konten bab ini.</p>";
    syncNavAndPreview();
    return;
  }

  state.originalPlainText = extractCleanText(html, {
    stripFurigana: state.prefs.stripFurigana
  });
  state.currentPlainText = state.editedMap[chapter.path] !== undefined
    ? state.editedMap[chapter.path]
    : state.originalPlainText;

  saveLastChapter(state.bookName, index);
  ui.updateStats(countTextStats(state.currentPlainText));
  syncNavAndPreview();
  updateChapterView();
  updateTocView();
  elements.contentWrap.scrollTop = 0;
  elements.readingProgressBar.style.width = "0%";
}

async function handleLoadEpub(file) {
  try {
    const parsed = await parseEpubFile(file);
    state.zip = parsed.zip;
    state.bookName = file.name;
    state.bookTitle = parsed.title;
    state.chapters = parsed.chapters;
    state.doneMap = loadDoneMap(file.name);
    state.editedMap = {};
    state.currentIndex = -1;
    state.isEditing = false;
    elements.findInChapter.value = "";

    const savedExcl = loadExcludedMap(file.name);
    if (savedExcl === null) {
      state.excludedMap = {};
      state.chapters.forEach((ch) => {
        if (ch.autoExclude) state.excludedMap[ch.path] = true;
      });
      saveExcludedMap(file.name, state.excludedMap);
    } else {
      state.excludedMap = savedExcl;
    }

    elements.bookTitle.textContent = parsed.title;
    syncNavAndPreview();
    updateTocView();

    if (state.chapters.length > 0) {
      const savedIdx = loadLastChapter(file.name);
      const firstActive = state.chapters.findIndex((ch) => !state.excludedMap[ch.path]);
      const startIdx = savedIdx >= 0 && savedIdx < state.chapters.length
        ? savedIdx
        : (firstActive >= 0 ? firstActive : 0);
      await openChapter(startIdx);
    }

    const exclCount = Object.keys(state.excludedMap).length;
    ui.showToast(`Terbuka ${state.chapters.length} bagian (${exclCount} non-cerita ditandai)!`);
  } catch (err) {
    alert(`Gagal membaca file EPUB: ${err.message}`);
    console.error(err);
  }
}

function bindExportOptionListeners() {
  const saveExportPrefs = () => {
    const opts = getExportOptions();
    state.prefs.chapterTemplate = opts.template;
    state.prefs.startNumber = opts.startNumber;
    state.prefs.zeroPad = opts.zeroPad;
    state.prefs.includeHeaderZip = opts.includeHeader;
    savePreferences(state.prefs);
    updateZipPreview();
  };
  elements.chapterTemplate.oninput = saveExportPrefs;
  elements.startNumber.oninput = saveExportPrefs;
  elements.zeroPad.oninput = saveExportPrefs;
  elements.includeHeaderZip.onchange = saveExportPrefs;
}

function bindEvents() {
  elements.toggleTocBtn.onclick = () => {
    if (window.innerWidth <= 768) {
      const isOpen = elements.sidebar.classList.contains("open");
      setTocDrawerOpen(!isOpen);
    } else {
      const collapsed = document.body.classList.toggle("toc-collapsed");
      elements.toggleTocBtn.setAttribute("aria-expanded", String(!collapsed));
    }
  };
  elements.closeTocBtn.onclick = () => setTocDrawerOpen(false);
  elements.tocBackdrop.onclick = () => setTocDrawerOpen(false);

  elements.fileInput.onchange = (e) => {
    if (e.target.files[0]) handleLoadEpub(e.target.files[0]);
  };

  elements.prevBtn.onclick = () => {
    const target = findAdjacentIndex(-1);
    if (target >= 0) openChapter(target);
  };
  elements.nextBtn.onclick = () => {
    const target = findAdjacentIndex(1);
    if (target >= 0) openChapter(target);
  };

  elements.copyAllBtn.onclick = async () => {
    if (!state.currentPlainText) {
      ui.showToast("Tidak ada teks untuk disalin.");
      return;
    }
    const ok = await copyToClipboard(getCopyPayload());
    ui.showToast(ok ? "Seluruh bab berhasil disalin!" : "Gagal menyalin teks!");
  };

  elements.exportZipBtn.onclick = () => handleExportZip();
  elements.copyAllActiveBtn.onclick = () => handleCopyAllActive();
  bindExportOptionListeners();

  elements.stripFurigana.onchange = () => {
    state.prefs.stripFurigana = elements.stripFurigana.checked;
    savePreferences(state.prefs);
    if (state.currentIndex >= 0) openChapter(state.currentIndex);
  };

  elements.skipExcluded.onchange = () => {
    state.prefs.skipExcluded = elements.skipExcluded.checked;
    savePreferences(state.prefs);
    syncNavAndPreview();
  };

  elements.includeTitleCopy.onchange = () => {
    state.prefs.includeTitleCopy = elements.includeTitleCopy.checked;
    savePreferences(state.prefs);
  };

  elements.viewMode.onchange = () => {
    state.prefs.viewMode = elements.viewMode.value;
    savePreferences(state.prefs);
    updateChapterView();
  };

  elements.fontSize.onchange = () => {
    state.prefs.fontSize = elements.fontSize.value;
    savePreferences(state.prefs);
    updateChapterView();
  };

  elements.fontFamily.onchange = () => {
    state.prefs.fontFamily = elements.fontFamily.value;
    savePreferences(state.prefs);
    updateChapterView();
  };

  elements.readerTheme.onchange = () => {
    state.prefs.readerTheme = elements.readerTheme.value;
    savePreferences(state.prefs);
    updateChapterView();
  };

  elements.findInChapter.oninput = () => updateChapterView();
  elements.findPrevBtn.onclick = () => jumpToHit(-1);
  elements.findNextBtn.onclick = () => jumpToHit(1);
  elements.searchToc.oninput = () => updateTocView();

  // Filter TOC & aksi massal pengecualian
  elements.tocFilterRow.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    if (btn.dataset.filter) {
      state.tocFilter = btn.dataset.filter;
      elements.tocFilterRow.querySelectorAll("[data-filter]").forEach((el) => {
        el.classList.toggle("active", el.dataset.filter === state.tocFilter);
      });
      updateTocView();
      return;
    }

    if (btn.dataset.action === "auto") {
      state.excludedMap = {};
      state.chapters.forEach((ch) => {
        if (ch.autoExclude) state.excludedMap[ch.path] = true;
      });
      saveExcludedMap(state.bookName, state.excludedMap);
      syncNavAndPreview();
      updateTocView();
      updateChapterView();
      ui.showToast(`Auto: ${Object.keys(state.excludedMap).length} bagian ditandai non-cerita`);
      return;
    }

    if (btn.dataset.action === "reset") {
      state.excludedMap = {};
      saveExcludedMap(state.bookName, state.excludedMap);
      syncNavAndPreview();
      updateTocView();
      updateChapterView();
      ui.showToast("Semua bagian diaktifkan kembali");
    }
  });

  // Saring cepat berdasarkan ambang karakter minimum
  elements.applyMinCharBtn.onclick = () => {
    if (!state.chapters.length) return;
    const minChars = Math.max(0, Number(elements.minCharInput.value) || 0);
    let newlyExcluded = 0;
    state.chapters.forEach((ch) => {
      if (ch.charCount < minChars && !state.excludedMap[ch.path]) {
        state.excludedMap[ch.path] = true;
        newlyExcluded++;
      }
    });
    saveExcludedMap(state.bookName, state.excludedMap);
    syncNavAndPreview();
    updateTocView();
    updateChapterView();
    ui.showToast(`${newlyExcluded} bagian < ${minChars} kar dikecualikan`);
  };

  // Progress baca & tombol kembali ke atas
  elements.contentWrap.addEventListener("scroll", () => {
    const el = elements.contentWrap;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 0 ? Math.min(100, (el.scrollTop / max) * 100) : 0;
    elements.readingProgressBar.style.width = `${pct.toFixed(1)}%`;
    elements.scrollTopBtn.hidden = el.scrollTop < 260;
  });

  elements.scrollTopBtn.onclick = () => {
    elements.contentWrap.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Shortcut keyboard '[' / ']' pindah bab & 'Escape' tutup drawer mobile
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setTocDrawerOpen(false);
      return;
    }
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if (e.key === "[") elements.prevBtn.click();
    if (e.key === "]") elements.nextBtn.click();
  });

  // Drag & Drop global (perbaikan kedip dragleave & guard optional chaining)
  document.addEventListener("dragover", (e) => {
    e.preventDefault();
    const dz = document.getElementById("dropzone");
    if (dz) dz.classList.add("dragover");
  });

  document.addEventListener("dragleave", (e) => {
    if (e.relatedTarget) return;
    const dz = document.getElementById("dropzone");
    if (dz) dz.classList.remove("dragover");
  });

  document.addEventListener("drop", (e) => {
    e.preventDefault();
    const dz = document.getElementById("dropzone");
    if (dz) dz.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file && file.name.toLowerCase().endsWith(".epub")) {
      handleLoadEpub(file);
    }
  });
}

// Inisialisasi awal
applyPreferencesToControls();
updateZipPreview();
bindEvents();
