// BARU: Decode aman agar karakter '%' literal tidak melempar URIError
function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// GANTI: Normalisasi path relatif EPUB (tangani '#', '?', '\', leading '/')
function resolvePath(basePath, relativePath) {
  const raw = safeDecode(String(relativePath || "").split("#")[0].split("?")[0])
    .replace(/\\/g, "/")
    .trim();
  if (!raw || /^(https?:|mailto:|data:)/i.test(raw)) return "";

  const baseParts = raw.startsWith("/") || !basePath
    ? []
    : basePath.replace(/\\/g, "/").split("/").slice(0, -1);

  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join("/");
}

// GANTI: Pencarian file JSZip bebas URIError, case-insensitive, & abaikan direktori
function findZipFile(zip, path) {
  if (!path) return null;
  if (zip.files[path] && !zip.files[path].dir) return zip.files[path];

  const decoded = safeDecode(path);
  if (zip.files[decoded] && !zip.files[decoded].dir) return zip.files[decoded];

  const lower = decoded.toLowerCase();
  for (const key of Object.keys(zip.files)) {
    const entry = zip.files[key];
    if (!entry.dir && key.toLowerCase() === lower) return entry;
  }
  return null;
}

// BARU: Pencari node XML kebal prefix namespace (opf:, ncx:, dc:, ocf:)
function getByLocalName(root, localName) {
  const target = localName.toLowerCase();
  return Array.from(root.getElementsByTagName("*")).filter(
    (el) => el.localName && el.localName.toLowerCase() === target
  );
}

// BARU: Klasifikasi otomatis bab cerita vs halaman non-cerita light novel
function classifyChapter(meta) {
  const filename = (meta.path.split("/").pop() || "").toLowerCase();
  const title = (meta.title || "").trim();
  const preview = (meta.preview || "").toLowerCase();
  const tags = `${meta.epubType || ""} ${meta.guideType || ""} ${meta.properties || ""}`.toLowerCase();

  // 1. Metadata resmi EPUB 2/3
  if (/\bnav\b/.test(meta.properties || "") || /\btoc\b|table-of-contents/.test(tags)) {
    return { category: "toc", autoExclude: true, autoReason: "Metadata TOC/Nav" };
  }
  if (/\bcover\b/.test(tags)) {
    return { category: "cover", autoExclude: true, autoReason: "Metadata Cover" };
  }
  if (/\btitle[- ]?page\b|half[- ]?title/.test(tags)) {
    return { category: "titlepage", autoExclude: true, autoReason: "Metadata Title Page" };
  }
  if (/\b(copyright|colophon|imprint|acknowledgments?|dedication|epigraph)\b/.test(tags)) {
    return { category: "copyright", autoExclude: true, autoReason: "Metadata Front/Backmatter" };
  }
  if (meta.linear === false) {
    return { category: "frontmatter", autoExclude: true, autoReason: "Spine non-linear" };
  }

  // 2. Halaman ilustrasi murni atau kosong/sangat pendek
  if (meta.imageCount > 0 && meta.charCount < 150) {
    return { category: "illustration", autoExclude: true, autoReason: "Halaman ilustrasi" };
  }
  if (meta.charCount < 40) {
    return { category: "short", autoExclude: true, autoReason: "Teks kosong/pendek" };
  }

  const fileCover = /(^|[^a-z])(cover|frontcover|backcover|hyoushi|表紙)([^a-z]|$)/i;
  const fileToc = /(^|[^a-z])(toc|contents|nav|daftar[-_]?isi|目次)([^a-z]|$)/i;
  const fileTitle = /(^|[^a-z])(title[-_]?page|halftitle|halaman[-_]?judul)([^a-z]|$)/i;
  const fileCopyright = /(copyright|colophon|imprint|hak[-_]?cipta|奥付)/i;
  const fileAfterword = /(afterword|atogaki|あとがき)/i;
  const filePromo = /(newsletter|signup|sign[-_]?up|also[-_]?by|about[-_]?the[-_]?author|catalog|promo|advertisement)/i;

  const titleCover = /^(cover|front\s*cover|back\s*cover|cover\s*page|hyoushi|表紙)(\s|$)/i;
  const titleToc = /^(table\s*of\s*contents|contents|toc|daftar\s*isi|目次)(\s|$)/i;
  const titlePage = /^(title\s*page|half\s*title|halaman\s*judul)(\s|$)/i;
  const titleAfterword = /^(afterword|author['’]?s?\s*note|translator['’]?s?\s*note|あとがき|catatan\s*penulis)/i;
  const titleCopyright = /(^(copyright|colophon|imprint|hak\s*cipta|奥付))|\b(all\s*rights\s*reserved|isbn)\b/i;
  const titlePromo = /(newsletter|mailing\s*list|sign\s*up\s*for|also\s*by|other\s*titles|about\s*the\s*author|thank\s*you\s*for\s*reading|preview\s*of|excerpt\s*from|sneak\s*peek|bonus\s*preview|yen\s*press|seven\s*seas|j-?novel\s*club|kodansha|download\s*our\s*app)/i;

  const isChapter = /(chapter|chap\b|ch\.?\s*\d+|bab\b|prologue|prolog|epilogue|epilog|interlude|side\s*story|extra|bonus\s*story|第[\d一二三四五六七八九十百千万]+[章話節]|プロローグ|エピローグ|幕間|番外編)/i;

  // 3. Pola nama file / judul non-cerita
  if (fileCover.test(filename) || titleCover.test(title)) {
    return { category: "cover", autoExclude: true, autoReason: "Cover" };
  }
  if (fileToc.test(filename) || titleToc.test(title)) {
    return { category: "toc", autoExclude: true, autoReason: "Daftar Isi (TOC)" };
  }
  if (fileTitle.test(filename) || titlePage.test(title)) {
    return { category: "titlepage", autoExclude: true, autoReason: "Title Page" };
  }
  if (filePromo.test(filename) || titlePromo.test(title)) {
    return { category: "backmatter", autoExclude: true, autoReason: "Promo/Newsletter/Penulis" };
  }
  if (fileAfterword.test(filename) || titleAfterword.test(title)) {
    return { category: "afterword", autoExclude: true, autoReason: "Afterword/Catatan" };
  }
  if (fileCopyright.test(filename) || titleCopyright.test(title)) {
    return { category: "copyright", autoExclude: true, autoReason: "Copyright/Imprint" };
  }

  // 4. Cek isi preview hanya bila bukan judul bab jelas (hindari false positive dialog cerita)
  const clearlyChapter = isChapter.test(title) || isChapter.test(filename);
  if (!clearlyChapter && meta.charCount < 2500 && /(copyright|all\s*rights\s*reserved|isbn|colophon|奥付|発行)/i.test(preview)) {
    return { category: "copyright", autoExclude: true, autoReason: "Isi Copyright/Imprint" };
  }
  if (!clearlyChapter && meta.charCount < 4500 && /(newsletter|mailing\s*list|sign\s*up|yen\s*press|seven\s*seas|j-?novel\s*club|also\s*by|about\s*the\s*author|advertisement|catalog)/i.test(preview)) {
    return { category: "backmatter", autoExclude: true, autoReason: "Isi Promo/Newsletter" };
  }

  if (clearlyChapter) {
    return { category: "chapter", autoExclude: false, autoReason: "Bab cerita" };
  }

  return {
    category: meta.charCount >= 500 ? "chapter" : "short",
    autoExclude: meta.charCount < 500,
    autoReason: meta.charCount >= 500 ? "Teks cerita panjang" : "Teks pendek (<500 kar)"
  };
}

export async function parseEpubFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);
  const parser = new DOMParser();

  // 1. Cari path file OPF dari container.xml (kebal namespace)
  const containerFile = findZipFile(zip, "META-INF/container.xml");
  if (!containerFile) {
    throw new Error("META-INF/container.xml tidak ditemukan di dalam file EPUB.");
  }

  const containerDoc = parser.parseFromString(await containerFile.async("text"), "application/xml");
  const opfPath = getByLocalName(containerDoc, "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath) {
    throw new Error("Path file OPF tidak ditemukan.");
  }

  // 2. Baca file OPF dengan pengecekan null
  const opfFile = findZipFile(zip, opfPath);
  if (!opfFile) {
    throw new Error(`File OPF tidak ditemukan di dalam EPUB: ${opfPath}`);
  }
  const opfDoc = parser.parseFromString(await opfFile.async("text"), "application/xml");

  const titleNode = getByLocalName(opfDoc, "title")[0];
  const title = titleNode ? titleNode.textContent.trim() : file.name;

  // 3. Kumpulkan manifest dan metadata guide (EPUB 2)
  const manifest = {};
  getByLocalName(opfDoc, "item").forEach((item) => {
    const id = item.getAttribute("id");
    if (!id) return;
    manifest[id] = {
      href: item.getAttribute("href") || "",
      mediaType: item.getAttribute("media-type") || "",
      properties: item.getAttribute("properties") || ""
    };
  });

  const guideTypes = {};
  getByLocalName(opfDoc, "reference").forEach((ref) => {
    const target = resolvePath(opfPath, ref.getAttribute("href") || "");
    const type = ref.getAttribute("type") || "";
    if (target && type) guideTypes[target] = type;
  });

  // 4. Ekstrak label & level judul bab (prioritas nav.xhtml EPUB 3, lalu fallback toc.ncx EPUB 2)
  const tocTitles = {};
  const tocLevels = {};

  const recordToc = (target, label, level) => {
    if (!target || !label) return;
    if (!tocTitles[target]) {
      tocTitles[target] = label;
      tocLevels[target] = level;
    }
  };

  for (const id of Object.keys(manifest)) {
    const m = manifest[id];
    if (!m.properties.split(/\s+/).includes("nav")) continue;
    const navPath = resolvePath(opfPath, m.href);
    const navFile = findZipFile(zip, navPath);
    if (!navFile) continue;

    const navDoc = parser.parseFromString(await navFile.async("text"), "text/html");
    const allNavs = Array.from(navDoc.querySelectorAll("nav"));
    const tocNav =
      allNavs.find((el) => /\btoc\b/.test(el.getAttribute("epub:type") || "") || el.getAttribute("role") === "doc-toc") ||
      allNavs[0];
    if (!tocNav) continue;

    const walkList = (listEl, level) => {
      Array.from(listEl.children).forEach((li) => {
        if (li.tagName.toLowerCase() !== "li") return;
        const link = Array.from(li.children).find((c) => c.tagName.toLowerCase() === "a");
        if (link) {
          const target = resolvePath(navPath, link.getAttribute("href"));
          const label = link.textContent.replace(/\s+/g, " ").trim();
          recordToc(target, label, level);
        }
        Array.from(li.children)
          .filter((c) => c.tagName.toLowerCase() === "ol" || c.tagName.toLowerCase() === "ul")
          .forEach((sub) => walkList(sub, level + 1));
      });
    };

    const rootList = tocNav.querySelector("ol, ul");
    if (rootList) walkList(rootList, 0);
  }

  for (const id of Object.keys(manifest)) {
    const m = manifest[id];
    if (m.mediaType !== "application/x-dtbncx+xml" && !/\.ncx$/i.test(m.href)) continue;
    const ncxPath = resolvePath(opfPath, m.href);
    const ncxFile = findZipFile(zip, ncxPath);
    if (!ncxFile) continue;

    const ncxDoc = parser.parseFromString(await ncxFile.async("text"), "application/xml");
    const navMap = getByLocalName(ncxDoc, "navMap")[0];
    if (!navMap) continue;

    const walkNavPoint = (node, level) => {
      Array.from(node.children).forEach((child) => {
        if (!child.localName || child.localName.toLowerCase() !== "navpoint") return;
        const label = getByLocalName(child, "text")[0]?.textContent?.replace(/\s+/g, " ").trim();
        const src = getByLocalName(child, "content")[0]?.getAttribute("src");
        if (label && src) {
          recordToc(resolvePath(ncxPath, src), label, level);
        }
        walkNavPoint(child, level + 1);
      });
    };
    walkNavPoint(navMap, 0);
  }

  // 5. Bangun daftar bab berdasarkan urutan spine + klasifikasi otomatis non-cerita
  const chapters = [];
  const itemrefs = getByLocalName(opfDoc, "itemref");
  for (let idx = 0; idx < itemrefs.length; idx++) {
    const ref = itemrefs[idx];
    const m = manifest[ref.getAttribute("idref")];
    if (!m) continue;
    if (m.mediaType && !/(html|xml)/i.test(m.mediaType)) continue;

    const fullPath = resolvePath(opfPath, m.href);
    if (!fullPath) continue;
    const linear = ref.getAttribute("linear") !== "no";

    let htmlTitle = "";
    let epubType = "";
    let imageCount = 0;
    let charCount = 0;
    let preview = "";

    const entry = findZipFile(zip, fullPath);
    if (entry) {
      const rawHtml = await entry.async("text");
      const doc = parser.parseFromString(rawHtml, "text/html");
      const body = doc.body;

      // Hanya cek epub:type pada body & container struktural langsung (hindari false positive epigraf di dalam bab)
      if (body) {
        const directSections = Array.from(body.children).filter(
          (el) => el.tagName && ["SECTION", "ARTICLE"].includes(el.tagName.toUpperCase())
        );
        epubType = [
          body.getAttribute("epub:type") || "",
          ...directSections.map((el) => el.getAttribute("epub:type") || "")
        ].join(" ").trim();
      }

      imageCount = doc.querySelectorAll("img, image").length;
      htmlTitle = (doc.querySelector("h1, h2, h3")?.textContent || doc.title || "")
        .replace(/\s+/g, " ")
        .trim();

      doc.querySelectorAll("script, style, noscript, rt, rp").forEach((el) => el.remove());
      const cleaned = (body?.textContent || "")
        .replace(/\u00a0/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      charCount = cleaned.length;
      preview = cleaned.slice(0, 500);
    }

    const chapterTitle = tocTitles[fullPath] || htmlTitle || `Bagian ${idx + 1}`;
    const info = classifyChapter({
      path: fullPath,
      title: chapterTitle,
      preview,
      charCount,
      imageCount,
      epubType,
      guideType: guideTypes[fullPath] || "",
      properties: m.properties,
      linear
    });

    chapters.push({
      index: chapters.length,
      path: fullPath,
      title: chapterTitle,
      tocLevel: tocLevels[fullPath] || 0,
      category: info.category,
      autoExclude: info.autoExclude,
      autoReason: info.autoReason,
      charCount,
      imageCount,
      linear
    });
  }

  return { zip, title, chapters };
}

export async function readChapterHtml(zip, chapterPath) {
  const file = findZipFile(zip, chapterPath);
  if (!file) return null;
  return await file.async("text");
}
