import { splitIntoChunks } from "./textCleaner.js";

const CATEGORY_LABELS = {
  cover: "COVER",
  toc: "TOC",
  titlepage: "JUDUL",
  copyright: "COPY",
  backmatter: "PROMO",
  afterword: "CATATAN",
  illustration: "ILUS",
  short: "PENDEK",
  frontmatter: "FRONT"
};

export function createUI(elements) {
  let toastTimer = null;

  function showToast(msg) {
    elements.toast.textContent = msg;
    elements.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 2000);
  }

  function updateProgress(chapters, doneMap, excludedMap = {}) {
    const activeChapters = chapters.filter((ch) => !excludedMap[ch.path]);
    const excludedCount = chapters.length - activeChapters.length;
    const doneCount = activeChapters.filter((ch) => doneMap[ch.path]).length;
    elements.progressText.textContent = excludedCount > 0
      ? `Progres: ${doneCount} / ${activeChapters.length} bab (${excludedCount} dikecualikan)`
      : `Progres: ${doneCount} / ${activeChapters.length} bab`;
  }

  function renderToc({
    chapters,
    currentIndex,
    doneMap,
    excludedMap = {},
    tocFilter = "all",
    filterText = "",
    onSelect,
    onToggleDone,
    onToggleExclude
  }) {
    const query = filterText.trim().toLowerCase();
    elements.tocList.innerHTML = "";
    let activeItemEl = null;
    let renderedCount = 0;

    chapters.forEach((ch) => {
      const isExcluded = !!excludedMap[ch.path];
      if (tocFilter === "story" && isExcluded) return;
      if (tocFilter === "excluded" && !isExcluded) return;

      if (query) {
        const hay = `${ch.title} ${ch.path} ${ch.category || ""} ${ch.autoReason || ""}`.toLowerCase();
        if (!hay.includes(query)) return;
      }

      renderedCount++;
      const item = document.createElement("div");
      item.className = "toc-item";
      if (ch.index === currentIndex) {
        item.classList.add("active");
        activeItemEl = item;
      }
      if (doneMap[ch.path]) item.classList.add("done");
      if (isExcluded) item.classList.add("excluded");

      const indentPx = Math.min(ch.tocLevel || 0, 3) * 10;
      if (indentPx > 0) item.style.paddingLeft = `${8 + indentPx}px`;

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "toc-check";
      checkbox.checked = !!doneMap[ch.path];
      checkbox.title = "Tandai selesai diterjemahkan";
      checkbox.onclick = (e) => {
        e.stopPropagation();
        onToggleDone(ch.path, checkbox.checked);
      };

      const titleSpan = document.createElement("span");
      titleSpan.className = "toc-title";
      titleSpan.textContent = ch.title;
      const charInfo = Number.isFinite(ch.charCount) ? `${ch.charCount.toLocaleString("id-ID")} kar` : "";
      titleSpan.title = [ch.title, ch.autoReason, charInfo].filter(Boolean).join(" — ");

      item.appendChild(checkbox);
      item.appendChild(titleSpan);

      if (ch.category && CATEGORY_LABELS[ch.category]) {
        const badge = document.createElement("span");
        badge.className = "toc-badge";
        badge.textContent = CATEGORY_LABELS[ch.category];
        item.appendChild(badge);
      }

      if (onToggleExclude) {
        const exBtn = document.createElement("button");
        exBtn.type = "button";
        exBtn.className = "toc-exclude-btn";
        exBtn.textContent = isExcluded ? "+" : "×";
        exBtn.title = isExcluded ? "Aktifkan kembali bagian ini" : "Kecualikan bagian ini";
        exBtn.onclick = (e) => {
          e.stopPropagation();
          onToggleExclude(ch.path, !isExcluded);
        };
        item.appendChild(exBtn);
      }

      item.onclick = () => onSelect(ch.index);
      elements.tocList.appendChild(item);
    });

    if (renderedCount === 0) {
      const empty = document.createElement("div");
      empty.className = "toc-empty";
      empty.textContent = chapters.length === 0
        ? "Buka file EPUB untuk melihat daftar isi."
        : "Tidak ada bagian yang cocok dengan filter.";
      elements.tocList.appendChild(empty);
    }

    if (activeItemEl && !query) {
      activeItemEl.scrollIntoView({ block: "nearest" });
    }
    updateProgress(chapters, doneMap, excludedMap);
  }

  // BARU: Highlight teks pencarian tanpa innerHTML agar aman dari XSS
  function appendHighlightedText(container, text, searchQuery, hitsOut) {
    const q = (searchQuery || "").trim();
    if (!q) {
      container.textContent = text;
      return;
    }
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(${escaped})`, "gi");
    const frag = document.createDocumentFragment();
    text.split(regex).forEach((part, idx) => {
      if (idx % 2 === 1) {
        const mark = document.createElement("mark");
        mark.className = "search-hit";
        mark.textContent = part;
        frag.appendChild(mark);
        hitsOut.push(mark);
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    });
    container.appendChild(frag);
  }

  function renderChapterContent({
    chapter,
    plainText,
    originalPlainText = "",
    viewMode,
    fontSize,
    fontFamily = "sans",
    readerTheme = "slate",
    isExcluded = false,
    isEdited = false,
    isEditing = false,
    searchQuery = "",
    onCopyChunk,
    onCopyChapter,
    onDownloadChapter,
    onToggleExcludeCurrent,
    onStartEdit,
    onSaveEdit,
    onCancelEdit
  }) {
    const readerBox = elements.readerBox;
    readerBox.innerHTML = "";
    const hits = [];

    const header = document.createElement("div");
    header.className = "chapter-header";

    const headingWrap = document.createElement("div");
    headingWrap.className = "chapter-heading-wrap";

    const heading = document.createElement("div");
    heading.className = "chapter-heading";
    heading.textContent = chapter.title;
    headingWrap.appendChild(heading);

    if (chapter.category && CATEGORY_LABELS[chapter.category]) {
      const catBadge = document.createElement("span");
      catBadge.className = "toc-badge";
      catBadge.textContent = CATEGORY_LABELS[chapter.category];
      headingWrap.appendChild(catBadge);
    }

    if (isEdited) {
      const editBadge = document.createElement("span");
      editBadge.className = "edited-badge";
      editBadge.textContent = "DIEDIT";
      headingWrap.appendChild(editBadge);
    }

    header.appendChild(headingWrap);

    const actions = document.createElement("div");
    actions.className = "chapter-actions";

    if (onCopyChapter && plainText && !isEditing) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "primary";
      copyBtn.textContent = " Salin Bab";
      copyBtn.onclick = () => onCopyChapter();
      actions.appendChild(copyBtn);
    }

    if (onDownloadChapter && plainText && !isEditing) {
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.textContent = " .txt";
      dlBtn.onclick = () => onDownloadChapter();
      actions.appendChild(dlBtn);
    }

    if (onStartEdit && !isEditing) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.textContent = " Edit";
      editBtn.onclick = () => onStartEdit();
      actions.appendChild(editBtn);
    }

    if (onToggleExcludeCurrent) {
      const exCurBtn = document.createElement("button");
      exCurBtn.type = "button";
      exCurBtn.textContent = isExcluded ? "+ Aktifkan Bab" : "× Kecualikan";
      if (isExcluded) exCurBtn.className = "is-excluded";
      exCurBtn.onclick = () => onToggleExcludeCurrent(chapter.path, !isExcluded);
      actions.appendChild(exCurBtn);
    }

    header.appendChild(actions);
    readerBox.appendChild(header);

    const fontPx = `${fontSize}px`;
    const styleClasses = `font-${fontFamily} theme-${readerTheme}`;

    // Mode Edit Inline
    if (isEditing) {
      const wrap = document.createElement("div");
      wrap.className = "edit-wrap";

      const textarea = document.createElement("textarea");
      textarea.className = `edit-textarea font-${fontFamily}`;
      textarea.style.fontSize = fontPx;
      textarea.spellcheck = false;
      textarea.value = plainText;

      const editActions = document.createElement("div");
      editActions.className = "edit-actions";

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "primary";
      saveBtn.textContent = "Simpan Perubahan";
      saveBtn.onclick = () => onSaveEdit(textarea.value);

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.textContent = "Reset ke Asli";
      resetBtn.onclick = () => {
        textarea.value = originalPlainText;
      };

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.textContent = "Batal";
      cancelBtn.onclick = () => onCancelEdit();

      editActions.appendChild(saveBtn);
      editActions.appendChild(resetBtn);
      editActions.appendChild(cancelBtn);

      wrap.appendChild(textarea);
      wrap.appendChild(editActions);
      readerBox.appendChild(wrap);
      return hits;
    }

    if (!plainText) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "(Bagian ini tidak memiliki teks — kemungkinan halaman ilustrasi atau cover.)";
      readerBox.appendChild(empty);
      return hits;
    }

    if (viewMode === "full") {
      const box = document.createElement("div");
      box.className = `plain-text ${styleClasses}`;
      box.style.fontSize = fontPx;
      appendHighlightedText(box, plainText, searchQuery, hits);
      readerBox.appendChild(box);
      return hits;
    }

    const limit = parseInt(viewMode.split("-")[1], 10);
    const chunks = splitIntoChunks(plainText, limit);

    chunks.forEach((chunk, i) => {
      const card = document.createElement("div");
      card.className = "chunk-card";

      const head = document.createElement("div");
      head.className = "chunk-head";
      const labelSpan = document.createElement("span");
      labelSpan.textContent = `Bagian ${i + 1} / ${chunks.length} (${chunk.length.toLocaleString("id-ID")} karakter)`;
      head.appendChild(labelSpan);

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "primary";
      copyBtn.textContent = ` Salin Bagian ${i + 1}`;
      copyBtn.onclick = () => onCopyChunk(chunk, `Bagian ${i + 1} disalin!`);
      head.appendChild(copyBtn);

      const body = document.createElement("div");
      body.className = `chunk-body ${styleClasses}`;
      body.style.fontSize = fontPx;
      appendHighlightedText(body, chunk, searchQuery, hits);

      card.appendChild(head);
      card.appendChild(body);
      readerBox.appendChild(card);
    });

    return hits;
  }

  function updateStats({ chars, words, paragraphs = 0, minutes = 0 }) {
    elements.stats.textContent =
      `${chars.toLocaleString("id-ID")} kar · ${words.toLocaleString("id-ID")} kata · ${paragraphs} prg · ~${minutes} mnt`;
  }

  function updateNavButtons(currentIndex, totalChapters, canPrev, canNext, activeCount = totalChapters) {
    elements.prevBtn.disabled = canPrev !== undefined ? !canPrev : currentIndex <= 0;
    elements.nextBtn.disabled = canNext !== undefined ? !canNext : currentIndex >= totalChapters - 1;
    elements.copyAllBtn.disabled = totalChapters === 0 || currentIndex < 0;
    elements.exportZipBtn.disabled = activeCount <= 0;
    elements.copyAllActiveBtn.disabled = activeCount <= 0;
  }

  function updateFindStatus(activeIdx, totalHits) {
    elements.findCount.textContent = totalHits > 0 ? `${activeIdx + 1}/${totalHits}` : "0/0";
    elements.findPrevBtn.disabled = totalHits === 0;
    elements.findNextBtn.disabled = totalHits === 0;
  }

  return {
    showToast,
    renderToc,
    renderChapterContent,
    updateStats,
    updateNavButtons,
    updateFindStatus
  };
}
